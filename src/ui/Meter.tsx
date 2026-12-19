/**
 * @file src/ui/Meter.tsx
 * @role Real-time stereo peak meter canvas driven directly by AnalyserNode via requestAnimationFrame.
 * @publicAPI Meter
 */

import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/engine';
import { StereoMeterReading } from '../audio/mixer';

interface MeterProps {
  /** 'master' reads master bus; number reads mixer track index */
  source: 'master' | number;
  height?: number;
  width?: number;
}

export const Meter: React.FC<MeterProps> = ({ source, height = 112, width = 16 }) => {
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

    const reading: StereoMeterReading = { left: 0, right: 0 };
    let peakL = 0;
    let peakR = 0;
    let holdL = 0;
    let holdR = 0;
    let rafId = 0;

    const toMeterNorm = (amp: number): number => {
      if (amp <= 0.0005) return 0;
      const db = 20 * Math.log10(amp);
      // Map -48 dB .. +3 dB -> 0 .. 1
      return Math.max(0, Math.min(1, (db + 48) / 51));
    };

    const drawBar = (x: number, barW: number, level: number, hold: number) => {
      const grad = ctx.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, '#5a9e48');
      grad.addColorStop(0.68, '#9ece6a');
      grad.addColorStop(0.84, '#e0af68');
      grad.addColorStop(0.95, '#e0913a');
      grad.addColorStop(1, '#f7768e');

      // Background trough
      ctx.fillStyle = '#121216';
      ctx.fillRect(x, 0, barW, height);

      // Active fill
      const fillH = Math.round(level * height);
      if (fillH > 0) {
        ctx.fillStyle = grad;
        ctx.fillRect(x, height - fillH, barW, fillH);
      }

      // Peak hold line
      if (hold > 0.02) {
        const py = Math.max(0, height - Math.round(hold * height));
        ctx.fillStyle = hold > 0.92 ? '#f7768e' : '#e6e6ec';
        ctx.fillRect(x, py, barW, 1.5);
      }

      // Subtle segment ticks
      ctx.fillStyle = 'rgba(27,27,31,0.45)';
      for (let y = 8; y < height; y += 6) {
        ctx.fillRect(x, y, barW, 1);
      }
    };

    const render = () => {
      if (source === 'master') {
        audioEngine.readMasterMeter(reading);
      } else {
        audioEngine.readTrackMeter(source, reading);
      }

      const normL = toMeterNorm(reading.left);
      const normR = toMeterNorm(reading.right);

      peakL = normL > peakL ? normL : peakL * 0.86;
      peakR = normR > peakR ? normR : peakR * 0.86;

      if (normL >= holdL) holdL = normL;
      else holdL = Math.max(0, holdL - 0.008);

      if (normR >= holdR) holdR = normR;
      else holdR = Math.max(0, holdR - 0.008);

      ctx.clearRect(0, 0, width, height);
      const gap = 2;
      const barW = Math.floor((width - gap) / 2);
      drawBar(0, barW, peakL, holdL);
      drawBar(barW + gap, barW, peakR, holdR);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [source, height, width]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className="rounded-[2px] border border-[#2a2a32] shrink-0"
      aria-label="Stereo peak meter"
    />
  );
};
