import React from 'react';

interface IconProps {
  name: string;
  className?: string;
  filled?: boolean;
  ariaHidden?: boolean;
}

export const Icon: React.FC<IconProps> = ({
  name,
  className = 'text-[20px]',
  filled = false,
  ariaHidden = true,
}) => {
  return (
    <span
      className={`material-symbols-outlined ${filled ? 'material-symbols-filled' : ''} ${className}`}
      aria-hidden={ariaHidden}
    >
      {name}
    </span>
  );
};
