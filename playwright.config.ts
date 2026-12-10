import {defineConfig} from '@playwright/test';

try{process.loadEnvFile?.('.env');}catch{}

const baseURL=process.env.E2E_BASE_URL||'http://localhost:3000';

export default defineConfig({
  testDir:'./e2e',
  timeout:45_000,
  retries:process.env.CI?2:0,
  workers:1,
  fullyParallel:false,
  use:{
    baseURL,
    trace:'on-first-retry',
    screenshot:'only-on-failure',
    video:'retain-on-failure',
  },
  projects:[
    {
      name:'desktop-chromium',
      use:{
        browserName:'chromium',
        viewport:{width:1440,height:900},
      },
    },
    {
      name:'mobile-chromium',
      use:{
        browserName:'chromium',
        viewport:{width:390,height:844},
        hasTouch:true,
        isMobile:true,
      },
    },
  ],
});
