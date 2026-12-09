'use client';
import type {ReactNode} from 'react';
import {MotionConfig} from 'framer-motion';
import {RouteProgress} from './route-progress';
import {ToastProvider} from './toast-provider';

export function AppProviders({children}:{children:ReactNode}) {
  return <MotionConfig reducedMotion="user">
    <ToastProvider>
      <RouteProgress/>
      {children}
    </ToastProvider>
  </MotionConfig>;
}
