import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import './wonderland.css';

export default function ChristmasWonderlandScene() {
  const canvas = useRef(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return undefined;
    const context = element.getContext('2d');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let tick = 0;
    let flakes = [];

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      flakes = Array.from({ length: 90 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 0.7 + Math.random() * 2,
        speed: 0.3 + Math.random() * 0.9,
        drift: (Math.random() - 0.5) * 0.45,
        alpha: 0.2 + Math.random() * 0.55,
      }));
      draw();
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        context.beginPath();
        context.fillStyle = `rgba(255,255,255,${flake.alpha})`;
        context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        context.fill();
        if (!reducedMotion) {
          flake.y += flake.speed;
          flake.x += flake.drift + Math.sin(tick / 45 + flake.y / 90) * 0.16;
          if (flake.y > height + 4) { flake.y = -4; flake.x = Math.random() * width; }
          if (flake.x < 0) flake.x = width;
          if (flake.x > width) flake.x = 0;
        }
      }
      tick += 1;
      if (!reducedMotion) frame = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="wonderland" aria-hidden="true">
      <canvas ref={canvas} className="snow-canvas" />
      <div className="aurora aurora-one" />
      <div className="aurora aurora-two" />
      <div className="moon" />
      <motion.svg className="sleigh" viewBox="0 0 330 145" animate={{ x: ['-36vw', '110vw'], y: [0, -9, 2, -6, 0] }} transition={{ duration: 32, repeat: Infinity, ease: 'linear' }}>
        <g fill="none" stroke="#f6c453" strokeWidth="3">
          <path d="M30 90Q8 75 2 58M65 90Q50 70 45 58M110 90Q95 72 90 58M140 92Q135 75 130 58" />
          <path d="M13 107Q100 125 207 105Q240 99 251 80" />
        </g>
        <g fill="#a96a41"><ellipse cx="25" cy="56" rx="18" ry="9"/><ellipse cx="69" cy="55" rx="18" ry="9"/><ellipse cx="113" cy="55" rx="18" ry="9"/><ellipse cx="148" cy="55" rx="18" ry="9"/></g>
        <g fill="none" stroke="#ead5a2" strokeWidth="3"><path d="m20 49-9-19m9 19 7-20M64 48 57 28m7 20 10-19m34 19-6-21m6 21 10-20m24 20-5-20m5 20 11-18"/></g>
        <circle cx="9" cy="56" r="5" fill="#ef4444" />
        <path d="M174 87q7-29 38-22l20 20 38 11-10 21h-78z" fill="#b91c1c" />
        <circle cx="210" cy="53" r="14" fill="#f4d0b1" />
        <path d="M195 51q4-23 28-13l9 15-22-5z" fill="#f8fafc" />
        <path d="M194 49q15-25 37-5l-2 6-33-4" fill="#b91c1c" />
        <path d="M222 77q-5 15-18 15" fill="none" stroke="#fff" strokeWidth="10" />
        <path d="M245 117q-50 15-102-1" fill="none" stroke="#f6c453" strokeWidth="5" />
        <circle cx="232" cy="85" r="3" fill="#ffd166" />
      </motion.svg>
      <svg className="holiday-tree" viewBox="0 0 190 300">
        <path d="m95 14 7 17 18 1-14 11 5 18-16-10-16 10 5-18-14-11 18-1z" fill="#f5c95d" />
        <path d="m95 55-47 61h25l-38 52h39l-44 60h130l-44-60h39l-38-52h25z" fill="#087354" />
        <path d="m95 55-33 63h66zm0 64-45 51h90zm0 51-45 59h90z" fill="#0b5b45" />
        <rect x="83" y="225" width="24" height="40" fill="#765039" />
        <g className="tree-baubles"><circle cx="83" cy="127" r="6" fill="#d92738"/><circle cx="113" cy="151" r="6" fill="#f6cb57"/><circle cx="71" cy="177" r="6" fill="#e63c49"/><circle cx="123" cy="198" r="6" fill="#d7f4ef"/><circle cx="95" cy="97" r="5" fill="#f6cb57"/><circle cx="99" cy="174" r="5" fill="#f6cb57"/><circle cx="90" cy="211" r="5" fill="#dc3545"/></g>
        <path d="M64 119q65 7 62 32t-62 25q-5 17 64 24" fill="none" stroke="#e7bc58" strokeWidth="3" />
      </svg>
      <span className="christmas-lights" />
    </div>
  );
}
