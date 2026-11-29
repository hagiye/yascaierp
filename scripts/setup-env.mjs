import { copyFileSync, existsSync } from 'node:fs';
for(const dir of ['.','apps/api','apps/web']) { const target=dir+'/.env'; if(!existsSync(target)) {copyFileSync(dir+'/.env.example',target); console.log('Created '+target);} }
