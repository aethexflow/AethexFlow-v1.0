import {rmSync} from 'node:fs';
// Do not retain orphaned JS when an optional module is retired.
rmSync('.modern-build',{recursive:true,force:true});
rmSync('MODERN-COMPILE-MANIFEST.json',{force:true});
