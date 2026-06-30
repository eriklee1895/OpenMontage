"""Seedream  V5 image generation via fal.ai API.
deep-thinking prompt understanding, native text in 14 languages, and precise control over dense layouts and structured designs.
"""
from __future__ import annotations

import base64
import os
import time
from pathlib import Path
from typing import Any

from tools.base_tool import (
    BaseTool,
    Determinism,
    ExecutionMode,
    ResourceProfile,
    RetryPolicy,
    ToolResult,
    ToolRuntime,
    ToolStability,
    ToolStatus,
    ToolTier,
)

DEFAULT_MODEL = "doubao-seedream-5-0-260128"
DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"
class SeedreamImage(BaseTool):
    name = "seedream_image"
    version = "0.1.0"
    tier = ToolTier.GENERATE
    capability = "image_generation"
    provider = "bytedance"
    stability = ToolStability.EXPERIMENTAL
    execution_mode = ExecutionMode.ASYNC
    determinism = Determinism.STOCHASTIC
    runtime = ToolRuntime.API

    dependencies = ["env:FAL_KEY", "env:ARK_API_KEY"]
    install_instructions = (
        "Set FAL_KEY to your fal.ai API key.\n"
        "  Get one at https://fal.ai/dashboard/keys"
    )
    agent_skills = ["visual-style", "seedream", "flux-best-practices"]

    capabilities = [
        "generate_image",
        "text_to_image",
        "structured_designs",
        "dense_layouts",
        "multi_language_text",
    ]
    supports = {
        "text_rendering": True,
        "color_palette": True,
        "custom_size": True,
        "structured_designs": True,
        "dense_layouts": True,
        "multi_language_text": True,
    }
    best_for = [
        "raster brand and campaign assets",
        "images with accurate text rendering",
        "structured designs and dense layouts",
        "multi-language text rendering (14 languages)",
    ]
    input_schema = {
            "type": "object",
            "required": ["prompt"],
            "properties": {
                "prompt": {"type": "string"},
                "image_size": {
                    "type": "string",
                    "enum": [
                        "square", "square_hd",
                        "landscape_4_3", "landscape_16_9",
                        "portrait_4_3", "portrait_16_9",
                        "auto_1K","auto_2K"
                    ],
                    "default": "auto_2K",
                },
                "num_images": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 4,
                    "default": 1,
                },
                "output_format": {
                    "type": "string",
                    "enum": ["jpeg", "png"],
                    "description": "Output image format. Use 'jpeg' for smaller file size with lossy compression (suitable for web/preview), or 'png' for lossless quality with transparency support (suitable for design assets and further editing).",
                },
                "enable_safety_checker": {
                    "type": "boolean",
                    "default": True,
                    "description": "If set to true, the safety checker will be enabled.",
                 },
                 "output_path": {"type": "string"}
        },
    }
    resource_profile = ResourceProfile(
        cpu_cores=1, ram_mb=512, vram_mb=0, disk_mb=100, network_required=True
    )
    retry_policy = RetryPolicy(max_retries=2, retryable_errors=["rate_limit", "timeout"])
    idempotency_key_fields = [
        "prompt",
        "image_size",
        "output_format",
        "num_images",
        "enable_safety_checker",
    ]
    side_effects = ["writes image file to output_path", "calls fal.ai queue API"]
    user_visible_verification = ["Inspect generated image for brand accuracy and text readability"]

    def _get_fal_api_key(self) -> str | None:
        return os.environ.get("FAL_KEY") or os.environ.get("FAL_AI_API_KEY")

    def _get_ark_api_key(self) -> str | None:
        return os.environ.get("ARK_API_KEY")

    def _should_use_ark(self, inputs: dict[str, Any]) -> bool:
        provider = str(inputs.get("provider", "")).lower()
        ark_fields = {"size", "reference_image", "sequential", "max_images", "web_search", "watermark", "output_dir"}
        return (
            provider in {"ark", "volcengine", "seedream_ark"}
            or bool(ark_fields.intersection(inputs))
        )

    def get_status(self) -> ToolStatus:
        if self._get_fal_api_key() or self._get_ark_api_key():
            return ToolStatus.AVAILABLE
        return ToolStatus.UNAVAILABLE

    def _estimate_fal_cost(self, inputs: dict[str, Any]) -> float:
        image_size = inputs.get("image_size", "auto_2K")
        num_images = inputs.get("num_images", 1)
        size_price_map = {
            "square": 0.0675,
            "square_hd": 0.135,
            "landscape_4_3": 0.0675,
            "landscape_16_9": 0.135,
            "portrait_4_3": 0.0675,
            "portrait_16_9": 0.135,
            "auto_1K": 0.0675,
            "auto_2K": 0.135,
        }
        unit_price = size_price_map.get(image_size, 0.135)
        return round(unit_price * num_images, 4)

    def _estimate_ark_cost(self, inputs: dict[str, Any]) -> float:
        n = max(1, int(inputs.get("max_images", 1)) if inputs.get("sequential") else 1)
        size = str(inputs.get("size", "2K")).upper()
        per_image = {"3K": 0.06, "4K": 0.10}.get(size, 0.04)
        return round(per_image * n, 4)

    def estimate_cost(self, inputs: dict[str, Any]) -> float:
        return (
            self._estimate_ark_cost(inputs)
            if self._should_use_ark(inputs)
            else self._estimate_fal_cost(inputs)
        )

    @staticmethod
    def _output_paths(
        output_path: str | None, count: int, output_format: str
    ) -> list[Path]:
        path = Path(output_path or f"seedream_image.{output_format}")
        if not path.suffix:
            path = path.with_suffix(f".{output_format}")
        if count == 1:
            return [path]
        return [
            path.with_name(f"{path.stem}_{index}{path.suffix}")
            for index in range(1, count + 1)
        ]

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        if self._should_use_ark(inputs):
            return self._execute_ark(inputs)

        import requests

        api_key = self._get_fal_api_key()
        if not api_key:
            return ToolResult(
                success=False,
                error="FAL_KEY or ARK_API_KEY not set. " + self.install_instructions,
            )

        start = time.time()
        prompt = inputs["prompt"]
        num_images = inputs.get("num_images", 1)
        if isinstance(num_images, bool) or not isinstance(num_images, int):
            return ToolResult(
                success=False, error="num_images must be an integer from 1 to 4."
            )
        if not 1 <= num_images <= 4:
            return ToolResult(
                success=False, error="num_images must be between 1 and 4."
            )
        submit_url = "https://queue.fal.run/bytedance/seedream/v5/pro/text-to-image"
        payload: dict[str, Any] = {
            "prompt": prompt,
            "image_size": inputs.get("image_size", "auto_2K"),
            "output_format": inputs.get("output_format", "jpeg"),
            "num_images": num_images,
            "enable_safety_checker": inputs.get("enable_safety_checker", True),
        }

        try:
            headers = {
                "Authorization": f"Key {api_key}",
                "Content-Type": "application/json",
            }

            submit_resp = requests.post(
                submit_url,
                headers=headers,
                json=payload,
                timeout=(10, 60),
            )
            submit_resp.raise_for_status()
            submit_data = submit_resp.json()
            request_id = submit_data.get("request_id")
            if not request_id:
                raise RuntimeError(
                    "Seedream submit succeeded but did not return request_id"
                )
            status_url = (
                f"https://queue.fal.run/bytedance/seedream/requests/"
                f"{request_id}/status"
            )
            elapsed = 0.0
            while elapsed < 300:
                status_resp = requests.get(
                    status_url,
                    headers=headers,
                    timeout=30,
                )
                status_resp.raise_for_status()
                status_data = status_resp.json()
                status = status_data.get("status")

                if status == "COMPLETED":
                    break
                elif status in ("FAILED", "CANCELLED"):
                    error_msg = status_data.get("error", "Unknown error")
                    raise RuntimeError(f"Seedream task {status}: {error_msg}")

                time.sleep(10)
                elapsed += 10

            if elapsed >= 300:
                raise RuntimeError(
                    f"Seedream task timed out after {300}s"
                )

            result_resp = requests.get(
                f"https://queue.fal.run/bytedance/seedream/requests/"
                f"{request_id}",
                headers=headers,
                timeout=30,
            )
            result_resp.raise_for_status()
            result_data = result_resp.json()

            images = result_data.get("images", [])
            if not images:
                raise RuntimeError("Seedream completed but no images returned")

            ext = inputs.get("output_format", "jpeg")
            expected_paths = self._output_paths(
                inputs.get("output_path"), len(images), ext
            )
            output_paths = []
            for img, output_path in zip(images, expected_paths):
                image_url = img.get("url")
                if not image_url:
                    continue
                image_resp = requests.get(image_url, timeout=60)
                image_resp.raise_for_status()

                output_path.parent.mkdir(parents=True, exist_ok=True)
                output_path.write_bytes(image_resp.content)
                output_paths.append(str(output_path))

        except Exception as e:
            return ToolResult(
                success=False,
                error=f"Seedream generation failed: {e}",
            )

        return ToolResult(
            success=True,
            data={
                "provider": "seedream",
                "model": "seedream_v5",
                "prompt": prompt,
                "request_id": request_id,
                "image_count": len(output_paths),
                "outputs": output_paths,
            },
            artifacts=output_paths,
            cost_usd=self.estimate_cost(inputs),
            duration_seconds=round(time.time() - start, 2),
            model="fal-ai/bytedance/seedream/v5",
        )

    def _get_base_url(self) -> str:
        return os.environ.get(
            "ARK_OPENAI_BASE_URL",
            os.environ.get("ARK_BASE_URL", DEFAULT_BASE_URL),
        )

    def _encode_reference(self, ref: str) -> str:
        """Local path -> data URL; HTTP(S) URL passes through unchanged."""
        if ref.startswith(("http://", "https://", "data:")):
            return ref
        path = Path(ref).expanduser()
        if not path.is_file():
            raise FileNotFoundError(f"Reference image not found: {ref}")
        ext = path.suffix.lower().lstrip(".")
        if ext == "jpg":
            ext = "jpeg"
        if not ext:
            ext = "png"
        b64 = base64.b64encode(path.read_bytes()).decode("ascii")
        return f"data:image/{ext};base64,{b64}"

    def _execute_ark(self, inputs: dict[str, Any]) -> ToolResult:
        api_key = self._get_ark_api_key()
        if not api_key:
            return ToolResult(
                success=False,
                error="ARK_API_KEY not set. " + self.install_instructions,
            )

        import requests

        start = time.time()
        prompt = inputs["prompt"]
        size = inputs.get("size", "2K")
        sequential = bool(inputs.get("sequential", False))
        max_images = int(inputs.get("max_images", 1))
        if max_images < 1:
            max_images = 1
        if max_images > 15:
            max_images = 15
        web_search = bool(inputs.get("web_search", False))
        watermark = bool(inputs.get("watermark", False))
        output_format = str(inputs.get("output_format", "png")).lower()
        if output_format == "jpg":
            output_format = "jpeg"

        # Build body
        body: dict[str, Any] = {
            "model": DEFAULT_MODEL,
            "prompt": prompt,
            "size": size,
            "output_format": output_format,
            "watermark": watermark,
        }

        if web_search:
            body["tools"] = [{"type": "web_search"}]

        if sequential and max_images > 1:
            body["sequential_image_generation"] = "auto"
            body["sequential_image_generation_options"] = {"max_images": max_images}

        ref = inputs.get("reference_image")
        if ref:
            try:
                refs: list[str] = []
                if isinstance(ref, list):
                    refs = [self._encode_reference(r) for r in ref if r]
                else:
                    refs = [self._encode_reference(ref)]
                if len(refs) == 1:
                    body["image"] = refs[0]
                elif len(refs) > 1:
                    body["image"] = refs
            except FileNotFoundError as e:
                return ToolResult(success=False, error=str(e))
            except Exception as e:
                return ToolResult(
                    success=False, error=f"Failed to encode reference image: {e}"
                )

        url = f"{self._get_base_url().rstrip('/')}/images/generations"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        try:
            response = requests.post(url, headers=headers, json=body, timeout=180)
        except requests.exceptions.Timeout:
            return ToolResult(success=False, error="Seedream API request timed out.")
        except Exception as e:
            return ToolResult(
                success=False, error=f"Seedream API request failed: {e}"
            )

        if response.status_code >= 400:
            try:
                err = response.json().get("error", {})
                msg = err.get("message") or response.text[:500]
                code = err.get("code") or response.status_code
            except Exception:
                msg = response.text[:500]
                code = response.status_code
            return ToolResult(
                success=False,
                error=f"Seedream API error ({code}): {msg}",
            )

        try:
            data = response.json()
        except Exception as e:
            return ToolResult(
                success=False, error=f"Failed to parse Seedream response: {e}"
            )

        items = data.get("data") or []
        if not items:
            return ToolResult(
                success=False, error="Seedream returned no images in response."
            )

        # Resolve output paths
        ext = "jpg" if output_format == "jpeg" else output_format
        multi = len(items) > 1
        output_paths: list[Path] = []

        if multi:
            out_dir_input = inputs.get("output_dir")
            if out_dir_input:
                out_dir = Path(out_dir_input).expanduser()
            elif inputs.get("output_path"):
                # Use parent of output_path as the directory.
                op = Path(inputs["output_path"]).expanduser()
                out_dir = op.parent if op.suffix else op
            else:
                out_dir = Path("seedream_output")
            out_dir.mkdir(parents=True, exist_ok=True)
            for i, _ in enumerate(items, start=1):
                output_paths.append(out_dir / f"image_{i:03d}.{ext}")
        else:
            single = inputs.get("output_path")
            if single:
                op = Path(single).expanduser()
            else:
                op = Path(f"seedream_output.{ext}")
            op.parent.mkdir(parents=True, exist_ok=True)
            output_paths.append(op)

        # Download / decode each image
        try:
            for item, out_path in zip(items, output_paths):
                out_path.parent.mkdir(parents=True, exist_ok=True)
                if item.get("b64_json"):
                    out_path.write_bytes(base64.b64decode(item["b64_json"]))
                elif item.get("url"):
                    img_resp = requests.get(item["url"], timeout=120)
                    img_resp.raise_for_status()
                    out_path.write_bytes(img_resp.content)
                else:
                    return ToolResult(
                        success=False,
                        error="Seedream response item has neither 'url' nor 'b64_json'.",
                    )
        except Exception as e:
            return ToolResult(
                success=False, error=f"Failed to save Seedream image: {e}"
            )

        artifact_paths = [str(p) for p in output_paths]

        return ToolResult(
            success=True,
            data={
                "provider": "seedream",
                "model": DEFAULT_MODEL,
                "prompt": prompt,
                "size": size,
                "sequential": sequential,
                "max_images": max_images,
                "images": artifact_paths,
                "output": artifact_paths[0],
                "format": ext,
                "revised_prompts": [
                    item.get("revised_prompt")
                    for item in items
                    if item.get("revised_prompt")
                ],
                "usage": data.get("usage"),
            },
            artifacts=artifact_paths,
            cost_usd=self._estimate_ark_cost(inputs),
            duration_seconds=round(time.time() - start, 2),
            model=f"seedream/{DEFAULT_MODEL}",
        )
