#!/usr/bin/env node
import { startService } from './index.js';

const workspace = process.argv[2];
if (!workspace) throw new Error('Usage: ai4s-server <workspace>');

const service = await startService({ workspace, discoveryDir: process.argv[3] });
process.once('SIGINT', service.close);
process.once('SIGTERM', service.close);
process.once('disconnect', service.close);
console.log(service.url);
