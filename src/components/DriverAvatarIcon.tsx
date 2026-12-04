import React from 'react';
import { AVATAR_EMBLEMS, AvatarId } from '../types/game';

interface DriverAvatarIconProps {
  avatarId: AvatarId;
  size?: number;
  className?: string;
}

export const DriverAvatarIcon: React.FC<DriverAvatarIconProps> = ({
  avatarId,
  size = 24,
  className = '',
}) => {
  const spec = AVATAR_EMBLEMS.find((e) => e.id === avatarId) ?? AVATAR_EMBLEMS[0];
  const color = spec.accentHex;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {avatarId === 'helmet' && (
        <>
          <path
            d="M7 18.5C7 11.8 11.4 7 17.5 7C22.4 7 26 10.6 26 15.6V19.5C26 21.8 24.3 23.5 22 23.8L11.2 25C8.7 25.2 7 23.4 7 20.9V18.5Z"
            stroke={color}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 13.5H25.2L24.5 18.2H16.2C14.7 18.2 13.8 17.2 14.1 15.7C14.3 14.4 14.9 13.5 15.5 13.5Z"
            fill={color}
            fillOpacity="0.28"
            stroke={color}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M9.5 21.2L15.5 20.6" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {avatarId === 'turbo' && (
        <>
          <circle cx="16" cy="16" r="9.5" stroke={color} strokeWidth="2.1" />
          <circle cx="16" cy="16" r="2.6" fill={color} />
          <path
            d="M16 13.4C16 10.3 18.4 8.2 21.2 9.4M18.3 17.3C21 18.9 21.6 22 19.2 23.8M13.7 17.3C11 18.9 8.2 17.8 8.3 14.8M14.2 14C12.2 11.6 13 8.4 15.8 7.8M17.8 14C20.5 12.6 23.5 14 23.7 17.1M16 18.6C16 21.6 13.5 23.8 10.8 22.6"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}

      {avatarId === 'crown' && (
        <>
          <path
            d="M5.5 22.5L7.5 10.5L12.8 15.2L16 8.5L19.2 15.2L24.5 10.5L26.5 22.5H5.5Z"
            fill={color}
            fillOpacity="0.22"
            stroke={color}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path d="M7 25.5H25" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}

      {avatarId === 'flame' && (
        <>
          <path
            d="M16.8 5.5C17.2 10.2 23 12 23 18.2C23 22.6 19.9 26 16 26C12.1 26 9 22.8 9 18.6C9 15.2 10.8 12.6 12.4 11C12.3 13 13.2 14.4 14.4 14.8C13.6 11.6 14.7 8 16.8 5.5Z"
            fill={color}
            fillOpacity="0.24"
            stroke={color}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M16.2 16.8C17.8 18.2 18.5 19.6 18.5 21.1C18.5 22.6 17.4 23.8 16 23.8C14.6 23.8 13.5 22.6 13.5 21.1C13.5 19.8 14.4 18.4 16.2 16.8Z"
            fill={color}
          />
        </>
      )}

      {avatarId === 'bolt' && (
        <path
          d="M17.8 5.5L8.5 17.2H15.4L13.8 26.5L23.5 14.6H16.6L17.8 5.5Z"
          fill={color}
          fillOpacity="0.25"
          stroke={color}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      )}

      {avatarId === 'shield' && (
        <>
          <path
            d="M16 5.5L25 8.8V16.2C25 21.2 21.2 24.8 16 26.5C10.8 24.8 7 21.2 7 16.2V8.8L16 5.5Z"
            fill={color}
            fillOpacity="0.2"
            stroke={color}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M11.5 16.2L14.8 19.4L21 12.8"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
};
