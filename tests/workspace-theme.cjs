const assert = require('node:assert/strict');
const fs = require('node:fs');
const {palette} = require('./load-workspace.cjs');
function luminance(hex) {
  const [r,g,b] = hex.slice(1).match(/../g).map(x => parseInt(x,16)/255)
    .map(x => x <= 0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
for (const [fg,bgs] of Object.entries({
  ink:['canvas','paper','subtle','tint'], muted:['canvas','paper','subtle'], faint:['paper'],
  link:['canvas','paper','tint'], paper:['navy','blue','success','danger','muted'],
  success:['paper','successBg'], warning:['paper','warningBg'], danger:['paper','dangerBg'],
})) for (const bg of bgs) {
  const a=luminance(palette[fg]), b=luminance(palette[bg]);
  assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,fg+' on '+bg);
}
for (const screen of ['account','archived-history','customer-dashboard','customer-edit','customer-report',
  'feedback-inbox','help-feedback','history','location-detail','shared','upload','walkthrough-detail','walkthrough']) {
  const source=fs.readFileSync('app/'+screen+'.tsx','utf8');
  assert.match(source,/<WorkspaceScreen\b/,screen);
  assert.doesNotMatch(source,/<AppBackdrop\b/,screen);
}
assert.match(fs.readFileSync('app/upload.tsx','utf8'), /onNavigationBlocked=\{isProcessing \|\| isFinalizing \|\| isDiscarding \? returnToPhotos/);
assert.match(fs.readFileSync('components/LabelSourcePhoto.tsx','utf8'), /backgroundColor: "rgba\(251,191,36,\.12\)"/);
console.log('PASS workspace routes, text contrast, processing guard and transparent label highlight');
