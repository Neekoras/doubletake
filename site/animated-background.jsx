import { motion } from 'motion/react';

export default function AnimatedBackground() {
  return <motion.i aria-hidden="true" layoutId="pair-underline" initial={false}
    transition={{ type: 'spring', stiffness: 520, damping: 40 }} />;
}
