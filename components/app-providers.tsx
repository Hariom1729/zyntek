'use client';
import type {ReactNode} from 'react';
import {MotionConfig} from 'framer-motion';
import {RouteProgress} from './route-progress';
import {ToastProvider} from './toast-provider';
import {LocaleProvider} from './locale-context';
import {SpaceUnitProvider} from './unit-context';

export function AppProviders({children}:{children:ReactNode}) {
  return <MotionConfig reducedMotion="user">
    <LocaleProvider>
      <SpaceUnitProvider>
        <ToastProvider>
          <RouteProgress/>
          {children}
        </ToastProvider>
      </SpaceUnitProvider>
    </LocaleProvider>
  </MotionConfig>;
}
