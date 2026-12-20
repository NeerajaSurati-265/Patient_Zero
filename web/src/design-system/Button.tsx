import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';
import { cx } from './cx';
import { Icon } from './Icon';
import type { IconName } from './Icon';

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'default' | 'small';
  icon?: IconName;
  children?: ReactNode;
}

export function Button({
  variant = 'default',
  size = 'default',
  icon,
  children,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        variant !== 'default' && styles[variant],
        size === 'small' && styles.small,
        className,
      )}
      {...rest}
    >
      {icon ? <Icon name={icon} size={size === 'small' ? 12 : 14} /> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  variant?: ButtonVariant;
  size?: 'default' | 'small';
  pressed?: boolean;
}

export function IconButton({
  icon,
  label,
  variant = 'default',
  size = 'default',
  pressed,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cx(
        styles.button,
        styles.icon,
        variant !== 'default' && styles[variant],
        size === 'small' && styles.small,
        pressed && styles.pressed,
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === 'small' ? 12 : 14} />
    </button>
  );
}
