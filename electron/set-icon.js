import fs from 'node:fs';
import pngToIco from 'png-to-ico';
import { rcedit } from 'rcedit';

const icoBuf = await pngToIco('build/icon.png');
fs.writeFileSync('build/icon.ico', icoBuf);

await rcedit('release/win-unpacked/Message Sender.exe', {
  icon: 'build/icon.ico',
});

console.log('Embedded build/icon.ico into release/win-unpacked/Message Sender.exe');
