import { useRef, useState } from 'react';

export default function TiltCard({ children, className = '', maxTilt = 6 }) {
  const ref = useRef(null);
  const [style, setStyle] = useState({
    transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)',
  });
  const [sheen, setSheen] = useState('radial-gradient(circle at 50% 50%, rgba(196,164,124,0.16), transparent 65%)');

  const handleMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateY = (x - 0.5) * maxTilt * 2;
    const rotateX = (0.5 - y) * maxTilt * 2;

    setStyle({
      transform: `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(1.015,1.015,1.015)`,
      transition: 'transform 0.16s ease-out',
    });
    setSheen(
      `radial-gradient(circle at ${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%, rgba(215,187,148,0.18), transparent 62%)`
    );
  };

  const handleLeave = () => {
    setStyle({
      transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)',
      transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
    });
  };

  return (
    <div
      ref={ref}
      className={`tilt-wrapper ${className}`}
      style={style}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      <div className="tilt-sheen" style={{ background: sheen }} />
      {children}
    </div>
  );
}
