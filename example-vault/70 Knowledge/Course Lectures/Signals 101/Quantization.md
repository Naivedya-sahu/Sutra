---
course: Signals 101
source: sample
---
# Quantization

## Subtopics
- [x] Uniform quantizer ✅ 2026-12-23
- [ ] Quantization noise model
- [ ] Coefficient quantization
- [ ] Limit cycles

## Essentials
- Noise is modelled as white, uniform in ±Δ/2, uncorrelated with the signal.
- Each extra bit buys ~6 dB SQNR.

## Formula
- $\Delta = \dfrac{2X_m}{2^{B}}$
- $\sigma_e^2 = \dfrac{\Delta^2}{12}$
- $\text{SQNR} \approx 6.02B + 1.76\ \text{dB}$

## Practice
- [x] Derive σe² = Δ²/12 from the uniform pdf ✅ 2026-12-22
    Worked it on paper; key step is the bilinear map.
- [ ] SQNR of a 12-bit ADC for a full-scale sine
- [ ] Why do limit cycles appear in IIR but not FIR?

## Learnings
- 2026-12-21 · Forgot that the step size scales with full-scale range.
