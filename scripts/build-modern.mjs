import{cpSync,existsSync,mkdirSync,rmSync,copyFileSync,writeFileSync,readdirSync,statSync,readFileSync}from'node:fs';import{join,extname}from'node:path';
const dist='dist';rmSync(dist,{recursive:true,force:true});mkdirSync(dist,{recursive:true});
const copy=(src,dst)=>{if(!existsSync(src))return;const st=statSync(src);if(st.isDirectory()){mkdirSync(dst,{recursive:true});for(const name of readdirSync(src))copy(join(src,name),join(dst,name))}else if(!['.html','.js'].includes(extname(src).toLowerCase())){mkdirSync(join(dst,'..'),{recursive:true});copyFileSync(src,dst)}};

const copyHtmlDir=(src,dst)=>{if(!existsSync(src))return;mkdirSync(dst,{recursive:true});for(const name of readdirSync(src)){const from=join(src,name),to=join(dst,name),st=statSync(from);if(st.isDirectory())copyHtmlDir(from,to);else{mkdirSync(join(to,'..'),{recursive:true});copyFileSync(from,to)}}};
for(const page of['privacy','terms','data-deletion','cookie-policy','refund-policy'])copyHtmlDir(`site/${page}`,`${dist}/${page}`);
copyHtmlDir('site/embedded-tools',`${dist}/embedded-tools`);
for(const f of['logo.png','favicon.ico','favicon-16x16.png','favicon-32x32.png','apple-touch-icon.png','icon-192.png','icon-512.png','manifest.webmanifest','site.webmanifest','og-image.png','robots.txt','llms.txt','llms-full.txt','sitemap.md'])copy(`site/${f}`,`${dist}/${f}`);
for(const d of['assets','data','downloads','services'])copy(`site/${d}`,`${dist}/${d}`);
copy('modern/static/modern.css',`${dist}/modern.css`);mkdirSync(`${dist}/modern`,{recursive:true});cpSync('.modern-build',`${dist}/modern`,{recursive:true});
const version=existsSync('VERSION.txt')?readFileSync('VERSION.txt','utf8').trim():'unknown';
const commit=String(process.env.COMMIT_REF||process.env.GITHUB_SHA||'local').trim();
writeFileSync(`${dist}/release.json`,JSON.stringify({product:'AethexFlow AI',version,commit,builtAt:new Date().toISOString()},null,2));
const description='AethexFlow AI is a privacy-conscious AI workspace with chat, project organization, media studios and focused tools for creators and small teams.';
const title='AethexFlow AI — Privacy-conscious AI workspace and focused tools';
const jsonLd=JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'Organization','@id':'https://aethexflow.online/#organization',name:'AethexFlow',url:'https://aethexflow.online/',logo:'https://aethexflow.online/logo.png'},{'@type':'WebSite','@id':'https://aethexflow.online/#website',name:'AethexFlow AI',url:'https://aethexflow.online/',publisher:{'@id':'https://aethexflow.online/#organization'}},{'@type':'WebApplication','@id':'https://aethexflow.online/#app',name:title,description,url:'https://aethexflow.online/',applicationCategory:'ProductivityApplication',operatingSystem:'Web',provider:{'@id':'https://aethexflow.online/#organization'}}]});
const html=`<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#ffffff"><meta name="description" content="${description}"><meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large"><link rel="canonical" href="https://aethexflow.online/"><link rel="describedby" href="/llms.txt"><meta property="og:site_name" content="AethexFlow"><meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="https://aethexflow.online/"><meta property="og:image" content="https://aethexflow.online/og-image.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="https://aethexflow.online/og-image.png"><link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest"><title>${title}</title><script type="application/ld+json">${jsonLd.replace(/</g,'\u003c')}</script><link rel="stylesheet" href="/modern.css"></head><body><div id="app"><main class="preload-home"><p class="eyebrow">AETHEXFLOW AI</p><h1>AI workspace for research, creation, analysis and focused tools</h1><p>${description}</p><nav aria-label="Primary"><a href="/tools">Tools</a> · <a href="/services">Services</a> · <a href="/about">About</a> · <a href="/trust">Trust</a></nav></main></div><noscript><main><h1>AethexFlow AI</h1><p>${description}</p><p><a href="/tools">AethexFlow Tools</a> · <a href="/services">Services</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/data-deletion">Data deletion</a> · <a href="/contact">Contact</a></p></main></noscript><script src="https://accounts.google.com/gsi/client" async defer></script><script src="https://assets.lemonsqueezy.com/lemon.js" defer></script><script type="module" src="/modern/app.js"></script></body></html>`;writeFileSync(`${dist}/index.html`,html);
writeFileSync(`${dist}/_redirects`,`/vqxmtprnkswzfdhy /vqxmtprnkswzfdhy/studio 302\n/vqxmtprnkswzfdhy/ /index.html 200!\n/vqxmtprnkswzfdhy/studio /index.html 200!\n/vqxmtprnkswzfdhy/studio.html /index.html 200!\n/vqxmtprnkswzfdhy/safety /index.html 200!\n/vqxmtprnkswzfdhy/safety.html /index.html 200!\n`);
writeFileSync(`${dist}/_headers`,`/vqxmtprnkswzfdhy*
  X-Robots-Tag: noindex, nofollow, noarchive
/account*
  X-Robots-Tag: noindex, nofollow
/settings*
  X-Robots-Tag: noindex, nofollow
/projects*
  X-Robots-Tag: noindex, nofollow
/library*
  X-Robots-Tag: noindex, nofollow
/memory*
  X-Robots-Tag: noindex, nofollow
/automations*
  X-Robots-Tag: noindex, nofollow
/my-workspace*
  X-Robots-Tag: noindex, nofollow
/chat*
  X-Robots-Tag: noindex, nofollow
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), microphone=(self), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://assets.lemonsqueezy.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https:; frame-src 'self' https: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'
`);
const routes=['/','/dashboard','/browser','/tools','/image','/video','/about','/privacy','/terms','/refund','/refund-policy','/cookie-policy','/data-deletion','/contact','/faq','/services','/portfolio','/trust','/how-we-work','/palestine'];
const lastmod=new Date().toISOString().slice(0,10);
writeFileSync(`${dist}/sitemap.xml`,`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.map((x,i)=>`<url><loc>https://aethexflow.online${x}</loc><lastmod>${lastmod}</lastmod><changefreq>${i===0?'weekly':'monthly'}</changefreq><priority>${i===0?'1.0':x==='/tools'?'0.9':'0.7'}</priority></url>`).join('')}</urlset>`);
console.log('AethexFlow TypeScript SPA assembled in dist/; approved isolated audio utility is included; unrelated legacy HTML not deployed.');
