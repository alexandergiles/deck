import re,sys
old=open(sys.argv[1] if len(sys.argv)>1 else '../index.html').read()  # model data is reused from the built page
i=old.find('<script type="application/json" id="deck-data">'); j=old.find('</script>',i)+9
data=old[i:j]
loads=open('loads.js').read().replace("if (typeof module !== 'undefined') module.exports = { calcLoads, beamDefs };","")
imp='<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}</script>'
app=open('app.js').read()
head,rest=app.split('\n\n',1)
out=open('head.html').read()+data+'\n'+imp+'\n<script type="module">\n'+head+'\n'+loads+'\n'+rest+'</script>\n</body>\n</html>\n'
open(sys.argv[2] if len(sys.argv)>2 else '../index.html','w').write(out); print(len(out))
