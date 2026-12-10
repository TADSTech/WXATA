import { useState } from 'react';
import { motion } from 'framer-motion';
import { Link2 } from 'lucide-react';

const r = (min: number, span: number) => Math.random() * span + min;
const makeBlob = () => ({
  w: r(200, 400), h: r(200, 400), dur: r(20, 20),
  x: [r(0, 100) + '%', r(0, 100) + '%', r(0, 100) + '%'],
  y: [r(0, 100) + '%', r(0, 100) + '%', r(0, 100) + '%'],
});

export const Mist = () => {
  // Random values are drawn once; drawing them in render re-randomised the blobs on every re-render.
  const [blobs] = useState(() => Array.from({ length: 5 }, makeBlob));
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden">
      {blobs.map((b, i) => (
        <motion.div
          key={i}
          className="absolute bg-accent-primary/5 blur-[120px] rounded-full"
          initial={{ width: b.w, height: b.h, x: b.x[0], y: b.y[0], opacity: 0.1 }}
          animate={{ x: [b.x[1], b.x[2]], y: [b.y[1], b.y[2]], opacity: [0.05, 0.15, 0.05] }}
          transition={{ duration: b.dur, repeat: Infinity, ease: "linear" }}
        />
      ))}
    </div>
  );
};

export const Chain = ({ delay = 0, x = "10%" }: { delay?: number, x?: string }) => {
  return (
    <motion.div 
      className="absolute top-0 bottom-0 flex flex-col items-center gap-1 opacity-20"
      style={{ left: x }}
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ 
        duration: 2, 
        repeat: Infinity, 
        repeatType: "reverse", 
        ease: "easeInOut",
        delay 
      }}
    >
      {[...Array(20)].map((_, i) => (
        <Link2 key={i} className="text-accent-primary w-8 h-8 rotate-90" />
      ))}
    </motion.div>
  );
};
