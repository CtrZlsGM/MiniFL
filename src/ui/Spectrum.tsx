/**
 * @file src/ui/Spectrum.tsx
 * @role Real-time Master FFT frequency spectrum canvas driven directly by AnalyserNode via requestAnimationFrame.
 * @publicAPI Spectrum
 */

import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/engine';

interface SpectrumProps {
  width?: number;
  height?: number;
}

export const Spectrum: React.FC<SpectrumProps> = ({ width = 220, height = 54 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const bins = new Uint8Array(new ArrayBuffer(128));
    let rafId = 0;

    const render = () => {
      ctx.fillStyle = '#141418';
      ctx.fillRect(0, 0, width, height);

      if (audioEngine.readMasterSpectrum(bins)) {
        const barCount = 36;
        const gap = 1.5;
        const barW = (width - gap * (barCount - 1)) / barCount;

        for (let i = 0; i < barCount; i++) {
          // Logarithmic-ish mapping so bass & mids span visually like FL Wave Candy / Parametric EQ
          const binIdx = Math.min(bins.length - 1, Math.floor(Math.pow(i / barCount, 1.55) * (bins.length - 4)));
          const val = bins[binIdx] / 255;
          const barH = Math.max(1, val * (height - 4));
          const x = i * (barW + gap);
          const y = height - barH - 2;

          ctx.fillStyle = val > 0.82 ? '#f7768e' : val > 0.55 ? '#e0913a' : '#9ece6a';
          ctx.fillRect(x, y, barW, barH);
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [width, height]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className="rounded-[3px] border border-[#2a2a32] shrink-0"
      aria-label="Master frequency spectrum"
    />
  );
};
