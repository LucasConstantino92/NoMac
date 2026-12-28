# patch_maps.py projeto : troca a parte iPhone do react-native-maps, na COPIA do projeto, pelo mapa do NoMac (maps/).
# Roda logo depois de instalar as dependencias, antes do CocoaPods. O AnimatedRegion e o Geojson continuam os do pacote.
import glob,json,os,shutil,sys
P=sys.argv[1]+'/node_modules/react-native-maps'; AQUI=os.path.dirname(os.path.abspath(__file__))+'/maps/'
if not os.path.isdir(P) or os.path.exists(P+'/ios/NMMap.m'): sys.exit()
D=next((d for d in ('src','lib') if glob.glob(f'{P}/{d}/AnimatedRegion.*s') and glob.glob(f'{P}/{d}/Geojson.*s*')),None)      # ate a 1.20 o codigo fica em lib/
if not D: print('Aviso: esta versão do react-native-maps é antiga e pode não abrir. Use a 1.0 ou mais nova.'); sys.exit()
S=f'{P}/{D}'
shutil.rmtree(P+'/ios',ignore_errors=True); os.makedirs(P+'/ios'); shutil.copy(AQUI+'NMMap.m',P+'/ios/')
google=os.path.exists(P+'/react-native-google-maps.podspec')
for f in glob.glob(P+'/*.podspec'): os.remove(f)
shutil.copy(AQUI+'react-native-maps.podspec',P); shutil.copy(AQUI+'nomac.js',S)
if google:      # o Podfile de quem usa o Google pede este tambem
    t=open(AQUI+'react-native-maps.podspec',encoding='utf-8').read().replace("s.name = 'react-native-maps'","s.name = 'react-native-google-maps'"); t='\n'.join(l for l in t.split('\n') if 'source_files' not in l and 'install_modules' not in l).rstrip()[:-3]+"  s.dependency 'react-native-maps'\nend\n"
    open(P+'/react-native-google-maps.podspec','w',encoding='utf-8').write(t)
NOMES={'MapMarker':'Marker','MapCallout':'Callout','MapCalloutSubview':'CalloutSubview','MapPolyline':'Polyline','MapPolygon':'Polygon','MapCircle':'Circle','MapHeatmap':'Heatmap','MapOverlay':'Overlay','MapUrlTile':'UrlTile','MapWMSTile':'WMSTile','MapLocalTile':'LocalTile'}
for a,n in NOMES.items():
    for f in glob.glob(f'{S}/{a}.*'): os.remove(f)
    open(f'{S}/{a}.js','w').write(f"export {{{n} as default, {n} as {a}}} from './nomac';\n")
for f in glob.glob(S+'/index.*')+glob.glob(S+'/MapView.*s*')+glob.glob(S+'/ProviderConstants.*'): os.remove(f)
open(S+'/ProviderConstants.js','w').write("export const PROVIDER_DEFAULT = undefined;\nexport const PROVIDER_GOOGLE = 'google';\n")
open(S+'/MapView.js','w').write("import {MapView, MAP_TYPES} from './nomac';\nexport const AnimatedMapView = MapView.Animated;\nexport {MAP_TYPES};\nexport default MapView;\n")
open(S+'/index.js','w').write("import {MapView, Marker, Overlay} from './nomac';\nexport * from './nomac';\nexport * from './ProviderConstants';\n"
  +''.join(f"export {{{a}}} from './{a}';\n" for a in NOMES)
  +"export {default as AnimatedRegion} from './AnimatedRegion';\nexport {default as Geojson} from './Geojson';\n"
  "export const Animated = MapView.Animated;\nexport const MarkerAnimated = Marker.Animated;\nexport const OverlayAnimated = Overlay.Animated;\nexport default MapView;\n")
j=json.load(open(P+'/package.json',encoding='utf-8')); j.pop('codegenConfig',None); j.pop('exports',None); j.pop('module',None)
j['main']=j['react-native']=j['source']=D+'/index.js'; json.dump(j,open(P+'/package.json','w',encoding='utf-8'),indent=2)
print('Mapa: o react-native-maps usa o OpenStreetMap no NoMac.')
