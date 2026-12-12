# Déjà View (NVIDIA DVLT): 3D reconstruction from images or video

**Status:** open question (4 Dec 2026): not a language model, so not a benchmark combination as this suite stands. Added from the owner's notes ("Images, 2d to 3d", linking the Hugging Face Space, whose page did not load its description for me). Nothing downloaded or run.
**Kind:** a vision model for a different kind of workload.
**Where it could run:** Linux with PyTorch 2.5 and CUDA 12.4. The card lists Ampere, Lovelace and Blackwell among supported GPU generations, which covers the RTX 3090 and RTX 4090 desktops; the Sparks and the RTX 5090 Laptop machine under WSL are Blackwell but unchecked (Arm, and the card names Linux only). **Not** the M5 Max by the card. At 117M parameters memory is not the limit for a few views; the card gives no VRAM figure and says the number of views is bounded by memory.

## What it is

[nvidia/dvlt](https://huggingface.co/nvidia/dvlt) (card read once), released 2 Jun 2026, paper arXiv 2605.30215: a feed-forward model that takes unposed RGB images or video and returns per-pixel depth, ray maps, a point cloud and each view's camera, in one pass. One transformer block applied 8 to 16 times, so quality can be traded for time. Code Apache 2.0 (parts under the VGGT licence); **weights under the NVIDIA License, "for research and development only"** (a fact, not a gate).

## Whose figures

NVIDIA's paper: matches or beats much larger feed-forward models on five benchmarks with 8 to 10x fewer parameters. Tested by NVIDIA on H100 and A100.

## Why it matters here

Small enough to share a 24 GB card with a language model, so it could be a tool an agent calls. No use for it is defined here yet.

**Last checked:** 4 Dec 2026. **Recheck when:** a task that needs 3D from images exists.
