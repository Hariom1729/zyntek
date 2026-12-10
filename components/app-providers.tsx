'use client';
import type {ReactNode} from 'react';
import {LazyMotion,MotionConfig} from 'framer-motion';
import {RouteProgress} from './route-progress';
import {ToastProvider} from './toast-provider';
import {LocaleProvider} from './locale-context';
import {SpaceUnitProvider} from './unit-context';

const loadMotionFeatures=()=>import('framer-motion').then(mod=>mod.domMax);

export function AppProviders({children}:{children:ReactNode}) {
  return <LazyMotion features={loadMotionFeatures}>
    <MotionConfig reducedMotion="user">
      <LocaleProvider>
        <SpaceUnitProvider>
          <ToastProvider>
            <RouteProgress/>
            {children}
          </ToastProvider>
        </SpaceUnitProvider>
      </LocaleProvider>
    </MotionConfig>
  </LazyMotion>;
}
