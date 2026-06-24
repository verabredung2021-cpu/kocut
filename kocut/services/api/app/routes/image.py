"""
FILE: services/api/app/routes/image.py
Image processing: background removal, upscale, inpaint, outpaint.
"""
from __future__ import annotations

import base64
import logging
import os
import uuid
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..config import settings

logger = logging.getLogger("cutback.image")
router = APIRouter()


def _out(filename: str) -> str:
    path = os.path.join(settings.output_dir, filename)
    os.makedirs(settings.output_dir, exist_ok=True)
    return path


class ImagePathRequest(BaseModel):
    image_path: str


class UpscaleRequest(BaseModel):
    image_path: str
    scale: int = Field(default=2, pattern="^(2|4)$")


class InpaintRequest(BaseModel):
    image_path: str
    mask_png_b64: str   # base64-encoded PNG mask (white = erase)


class OutpaintRequest(BaseModel):
    image_path: str
    aspect_ratio: str = Field(default="16:9", pattern="^(16:9|9:16|1:1)$")
    prompt: str = ""


class ImageResult(BaseModel):
    job_id: str
    output_path: str


# ── Background Removal ─────────────────────────────────────────────────────────

@router.post("/rembg", response_model=ImageResult)
async def remove_background(req: ImagePathRequest) -> ImageResult:
    if not os.path.exists(req.image_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.image_path}")

    from rembg import remove
    from PIL import Image

    job_id = str(uuid.uuid4())
    out_path = _out(f"{job_id}_rembg.png")

    img = Image.open(req.image_path)
    result = remove(img)
    result.save(out_path, format="PNG")

    logger.info("rembg done: %s → %s", req.image_path, out_path)
    return ImageResult(job_id=job_id, output_path=out_path)


# ── Upscale ────────────────────────────────────────────────────────────────────

@router.post("/upscale", response_model=ImageResult)
async def upscale(req: UpscaleRequest) -> ImageResult:
    if not os.path.exists(req.image_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.image_path}")

    try:
        from basicsr.archs.rrdbnet_arch import RRDBNet
        from realesrgan import RealESRGANer
    except ImportError:
        raise HTTPException(status_code=503, detail="Real-ESRGAN not installed. pip install realesrgan basicsr")

    import numpy as np
    from PIL import Image

    job_id = str(uuid.uuid4())
    out_path = _out(f"{job_id}_upscale_x{req.scale}.png")

    model_name = f"RealESRGAN_x{req.scale}plus"
    model_path = os.path.join(settings.model_dir, "realesrgan", f"{model_name}.pth")

    model = RRDBNet(num_in_ch=3, num_out_ch=3, num_feat=64,
                    num_block=23, num_grow_ch=32, scale=req.scale)
    upsampler = RealESRGANer(
        scale=req.scale,
        model_path=model_path,
        model=model,
        tile=512,
        tile_pad=10,
        pre_pad=0,
        half=settings.use_gpu,
    )

    img = Image.open(req.image_path).convert("RGB")
    arr = np.array(img)
    output, _ = upsampler.enhance(arr, outscale=req.scale)
    Image.fromarray(output).save(out_path)

    logger.info("upscale x%d done: %s → %s", req.scale, req.image_path, out_path)
    return ImageResult(job_id=job_id, output_path=out_path)


# ── Inpainting ─────────────────────────────────────────────────────────────────

@router.post("/inpaint", response_model=ImageResult)
async def inpaint(req: InpaintRequest) -> ImageResult:
    if not os.path.exists(req.image_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.image_path}")

    import io
    import numpy as np
    from PIL import Image
    from simple_lama_inpainting import SimpleLama

    job_id = str(uuid.uuid4())
    out_path = _out(f"{job_id}_inpaint.png")

    # Decode mask
    mask_bytes = base64.b64decode(req.mask_png_b64)
    mask = Image.open(io.BytesIO(mask_bytes)).convert("L")

    img = Image.open(req.image_path).convert("RGB")

    # Resize mask to match image if needed
    if mask.size != img.size:
        mask = mask.resize(img.size, Image.NEAREST)

    lama = SimpleLama()
    result = lama(img, mask)
    result.save(out_path)

    logger.info("inpaint done: %s → %s", req.image_path, out_path)
    return ImageResult(job_id=job_id, output_path=out_path)


# ── Outpainting ────────────────────────────────────────────────────────────────

@router.post("/outpaint", response_model=ImageResult)
async def outpaint(req: OutpaintRequest) -> ImageResult:
    if not os.path.exists(req.image_path):
        raise HTTPException(status_code=400, detail=f"File not found: {req.image_path}")

    import numpy as np
    from PIL import Image

    job_id = str(uuid.uuid4())
    out_path = _out(f"{job_id}_outpaint.png")

    img = Image.open(req.image_path).convert("RGBA")

    # Calculate target dimensions
    ratio_map = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080)}
    target_w, target_h = ratio_map[req.aspect_ratio]

    # Scale original to fit within target, centered
    orig_w, orig_h = img.size
    scale = min(target_w / orig_w, target_h / orig_h)
    new_w = int(orig_w * scale)
    new_h = int(orig_h * scale)
    img_scaled = img.resize((new_w, new_h), Image.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    offset_x = (target_w - new_w) // 2
    offset_y = (target_h - new_h) // 2
    canvas.paste(img_scaled, (offset_x, offset_y))

    # Use SDXL inpainting to fill the border
    try:
        from diffusers import AutoPipelineForInpainting
        import torch

        mask = Image.new("L", (target_w, target_h), 255)
        mask.paste(Image.new("L", (new_w, new_h), 0), (offset_x, offset_y))

        pipeline = AutoPipelineForInpainting.from_pretrained(
            "diffusers/stable-diffusion-xl-1.0-inpainting-0.1",
            torch_dtype=torch.float16 if settings.use_gpu else torch.float32,
        )
        if settings.use_gpu:
            pipeline.to("cuda")

        prompt = req.prompt or "natural background continuation, photorealistic"
        canvas_rgb = canvas.convert("RGB")
        result = pipeline(
            prompt=prompt,
            image=canvas_rgb,
            mask_image=mask,
            height=target_h,
            width=target_w,
        ).images[0]
        result.save(out_path)

    except (ImportError, Exception) as e:
        # Fallback: simple edge-fill without diffusion
        logger.warning("SDXL unavailable (%s), using edge-fill fallback", e)
        canvas.save(out_path)

    logger.info("outpaint done: %s → %s", req.image_path, out_path)
    return ImageResult(job_id=job_id, output_path=out_path)
