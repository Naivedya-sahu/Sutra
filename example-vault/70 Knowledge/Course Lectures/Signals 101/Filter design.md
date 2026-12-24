---
course: Signals 101
source: sample
---
# Filter design

## Subtopics
- [ ] Bilinear transform
- [ ] Windowing
- [ ] Parks-McClellan

## Essentials
- Bilinear transform warps frequency: pre-warp critical edges.

## Formula
- $s = \dfrac{2}{T}\dfrac{1-z^{-1}}{1+z^{-1}}$

## Practice
- [x] Design a 2nd-order Butterworth LPF at 1 kHz, fs = 8 kHz ✅ 2026-12-22
    Worked it on paper; key step is the bilinear map.
- [ ] Hamming vs Hann: main-lobe width and side-lobe level

## Learnings
