const fs=require('node:fs'),path=require('node:path');const base=path.resolve(__dirname,'..');
fs.copyFileSync(path.join(base,'assets','starter','LICENSES.txt'),path.join(base,'dist','STARTER-LICENSES.txt'));
fs.copyFileSync(path.join(base,'assets','starter','catalog.json'),path.join(base,'dist','STARTER-CATALOG.json'));
