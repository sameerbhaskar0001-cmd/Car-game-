import React from 'react';
import { WeatherMode } from '../types/game';

interface WeatherIconProps {
  mode: WeatherMode;
  className?: string;
}

export const WeatherIcon: React.FC<WeatherIconProps> = ({
  mode,
  className = 'w-4 h-4',
}) => {
  if (mode === 'clear') {
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
      </svg>
    );
  }

  if (mode === 'overcast') {
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6.5 17.5h11a3.8 3.8 0 0 0 .5-7.56A5.2 5.2 0 0 0 7.9 8.8a4 4 0 0 0-1.4 8.7Z" />
      </svg>
    );
  }

  if (mode === 'light_rain') {
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6.5 13.5h11a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 5.4a3.8 3.8 0 0 0-1.7 8.1Z" />
        <path d="M8.5 17l-1 2.8M12.5 17l-1 2.8M16.5 17l-1 2.8" />
      </svg>
    );
  }

  // heavy_storm
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 13h11.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 5a3.8 3.8 0 0 0-2.2 8Z" />
      <path d="M12.5 13.5l-2 4h2.5l-1.5 3.5" />
      <path d="M7.5 16.5l-1 3M17 16.5l-1 3" />
    </svg>
  );
};
