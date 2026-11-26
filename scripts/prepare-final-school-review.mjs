import fs from 'node:fs';
let s=fs.readFileSync('scripts/zoom-final-review-server.mjs','utf8').replace("'heavy':path.join(root,'dist/current/model.glb')","'heavy':path.join(root,'dist/current/model.glb'),'school':'D:/GLB-TEST/school.glb'").replaceAll('(small|5towers|heavy)','(small|5towers|heavy|school)').replace('listen(8403','listen(8404');
fs.writeFileSync('scripts/zoom-final-school-server.mjs',s);
