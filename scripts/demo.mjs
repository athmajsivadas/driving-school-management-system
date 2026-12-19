// Start a local Next.js process with demo mode enabled only for that process.
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
const next=createRequire(import.meta.url).resolve('next/dist/bin/next')
const child=spawn(process.execPath,[next,'dev','--webpack','--hostname','127.0.0.1',...process.argv.slice(2)],{stdio:'inherit',env:{...process.env,FIRSTGEAR_DEMO:'1'}})
child.on('exit',code=>process.exitCode=code??1)
