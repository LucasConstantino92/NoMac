# patch.py projeto NM : adapta a COPIA de um projeto Expo/React Native (node_modules e Pods) ao SDK do motor.
# Pode repetir. Nunca aponte para a pasta original de quem usa: rn.sh so chama com a copia.
import re,sys,os,glob
A,NM=sys.argv[1:3]; N=A+'/node_modules'; I=A+'/ios'; PODS=I+'/Pods'; SIM='ios-arm64_x86_64-simulator'
def le(p):
    try: return open(p,encoding='utf-8').read()
    except (FileNotFoundError,NotADirectoryError): return ''
def poe(p,t):
    if os.path.exists(p) and le(p)!=t:
        if not os.access(p,os.W_OK): os.chmod(p,os.stat(p).st_mode|0o200)   # o CocoaPods grava os seus so para leitura
        open(p,'w',encoding='utf-8').write(t)
def ed(p,*subs):
    t=le(p)
    if not t: return
    for a,b in subs:
        if isinstance(a,str):
            if a not in t or (a in b and b in t):
                if b and b not in t: print('NoMac: trecho diferente do esperado em',os.path.relpath(p,A))
                continue
            t=t.replace(a,b)
        else: t=a.sub(b,t)
    poe(p,t)
def pacote(n):
    return next((d for d in (f'{N}/{n}',f'{N}/expo/node_modules/{n}') if os.path.isdir(d)),f'{N}/{n}')

# 1. Pods: caminhos dos frameworks prontos, macros para o Swift e biblioteca de compatibilidade
JSI=f'{N}/expo-modules-jsi/apple/Products/ExpoModulesJSI.xcframework/{SIM}'
FW={r'\$\{PODS_XCFRAMEWORKS_BUILD_DIR\}/React-Core-prebuilt':'${PODS_ROOT}/React-Core-prebuilt/React.xcframework/'+SIM,
 r'\$\{PODS_XCFRAMEWORKS_BUILD_DIR\}/ReactNativeDependencies':'${PODS_ROOT}/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework/'+SIM,
 r'\$\{PODS_XCFRAMEWORKS_BUILD_DIR\}/hermes-engine/Pre-built':'${PODS_ROOT}/hermes-engine/destroot/Library/Frameworks/universal/hermesvm.xcframework/'+SIM,
 r'[^"]*(?:XCFrameworkIntermediates|PODS_XCFRAMEWORKS_BUILD_DIR\})/ExpoModulesJSI':JSI}
MACROS=["-D__deprecated=__attribute__((deprecated))","-D__deprecated_msg(m)=__attribute__((deprecated(m)))","-D__unused=__attribute__((unused))","-DDEPRECATED_ATTRIBUTE=__attribute__((deprecated))","-DDEPRECATED_MSG_ATTRIBUTE(m)=__attribute__((deprecated(m)))","-DCG_BOXABLE=__attribute__((objc_boxable))","-DCFHTTPMessageRef=CFTypeRef","-DAPI_TO_BE_DEPRECATED=100000","-DNS_SWIFT_NONISOLATED="]
plug=glob.glob(N+'/@expo/modules-macros-linux-x64/ExpoModulesMacros')+glob.glob(N+'/expo/node_modules/@expo/modules-macros-linux-x64/ExpoModulesMacros')
def macro(t): return re.sub(r'[^" ]*expo-modules-macros/apple/ExpoModulesMacros#',lambda m:plug[0]+'#',t) if plug else t
if plug: os.chmod(plug[0],0o755)
for x in glob.glob(PODS+'/Target Support Files/*/*.xcconfig'):
    t=le(x); alvo=x.split('/')[-2]
    for a,b in FW.items(): t=re.sub('"'+a+'"',lambda m,b=b:'"'+b+'"',t)
    if any(d not in t for d in MACROS):
        sw=' '.join('-Xcc "%s"'%d for d in MACROS if d not in t)
        t=re.sub(r'(?m)^(OTHER_SWIFT_FLAGS = .*)$',lambda m:m[1]+' '+sw,t) if 'OTHER_SWIFT_FLAGS' in t else t+'\nOTHER_SWIFT_FLAGS = $(inherited) '+sw+'\n'
    if 'BUNDLE_FORMAT' not in t: t+='\nBUNDLE_FORMAT = shallow\n'
    t=macro(t)
    if alvo.startswith('Pods-') and '"NoMacCompat"' not in t:
        sensores=' -framework "CoreMotion"' if os.path.isdir(N+'/react-native-reanimated') else ''   # a Apple liga sozinha pelo import
        extra=f'{sensores} -framework "Security" -F"{NM}/compat" -framework "NoMacCompat"'
        t=re.sub(r'(?m)^(OTHER_LDFLAGS = .*)$',lambda m:m[1]+extra,t) if 'OTHER_LDFLAGS' in t else t+'\nOTHER_LDFLAGS = $(inherited)'+extra+'\n'
    c=f'{N}/expo-modules-core/common/cpp/JSI"'
    if alvo=='ExpoModulesCore' and c not in t: t=re.sub(r'(?m)^(HEADER_SEARCH_PATHS = .*)$',lambda m:m[1]+' "'+c,t)
    # o motor ignora USER_HEADER_SEARCH_PATHS e os cabecalhos achados so pelo nome
    m=re.search(r'(?m)^USER_HEADER_SEARCH_PATHS = (.*)$',t); mais=[y for y in m[1].split() if y!='$(inherited)'] if m else []
    if alvo=='RNScreens': mais.append(f'"{N}/react-native-screens/cpp"')
    for y in mais:
        if y not in (re.search(r'(?m)^HEADER_SEARCH_PATHS = .*$',t) or [''])[0]: t=re.sub(r'(?m)^(HEADER_SEARCH_PATHS = .*)$',lambda m,y=y:m[1]+' '+y,t)
    poe(x,t)
for p in glob.glob(I+'/*.xcodeproj/project.pbxproj')+[PODS+'/Pods.xcodeproj/project.pbxproj']:
    t=macro(le(p).replace('shellPath = /bin/sh;','shellPath = /bin/bash;'))
    if '/Pods.xcodeproj' in p:
        t=re.sub(r'\$\{DERIVED_SOURCES_DIR\}','${DERIVED_FILE_DIR}',t).replace('$(DERIVED_SOURCES_DIR)','$(DERIVED_FILE_DIR)').replace('$DERIVED_SOURCES_DIR','$DERIVED_FILE_DIR')
        t='\n'.join(l.replace('${BUILT_PRODUCTS_DIR}','${PODS_CONFIGURATION_BUILD_DIR}/${TARGET_NAME}') if 'modulemap' in l or 'umbrella' in l or 'Compatibility' in l else l for l in t.split('\n'))
    poe(p,t)
for p in glob.glob(I+'/*/*.storyboard'): poe(p,le(p).replace('"1/3"','"0.333333"'))

# 2. cabecalhos do React
H=f'{PODS}/React-Core-prebuilt/React.xcframework/{SIM}/React.framework/Headers'
for d in (f'{PODS}/React-Core-prebuilt',N+'/react-native/React',N+'/react-native/Libraries'):
    for h in glob.glob(d+'/**/*.h',recursive=True):
        t=le(h) if os.path.isfile(h) else ''
        if 'NS_ENUM(' in t: poe(h,re.sub(r'NS_ENUM\(([A-Za-z0-9_]+)\) *\{',r'enum : \1 {',t))
if os.path.isdir(H):
    open(H+'/NoMacSwift.h','w').write('''// O SDK do motor esconde do Swift as classes Objective-C que ele reimplementa em Swift.
#if defined(__swift__)
#import <Foundation/Foundation.h>
@class NSURLRequest, NSMutableURLRequest, NSURLQueryItem, NSURLResponse, NSHTTPURLResponse, NSURLSession, NSURLSessionConfiguration, NSURLSessionTask, NSURLSessionDataTask;
typedef NSUInteger NSURLRequestCachePolicy;
#endif
''')
    t=le(H+'/React-umbrella.h')
    if 'NoMacSwift' not in t: poe(H+'/React-umbrella.h','#import <React/NoMacSwift.h>\n'+t)
    for h in glob.glob(H+'/*.h'):
        t=le(h)
        if 'dispatch_queue_t' not in t or 'defined(__swift__)' in t: continue
        t=re.sub(r'(?m)^(@property *\([^)]*)strong([^)]*\) *dispatch_queue_t.*)$',r'#if defined(__swift__)\n\1assign\2\n#else\n\1strong\2\n#endif',t)
        t=re.sub(r'(?m)^@property \(nonatomic, strong, readonly\)\n( +dispatch_queue_t)',r'#if defined(__swift__)\n@property (nonatomic, assign, readonly)\n#else\n@property (nonatomic, strong, readonly)\n#endif\n\1',t); poe(h,t)
    h=H+'/RCTPushNotificationManager.h'; t=le(h)
    if t and 'UserNotifications/' not in t: poe(h,t.replace('#import','#import <UserNotifications/UserNotifications.h>\n#import',1))

# 3. Expo
R=N+'/expo-modules-core/ios/'
if os.path.isdir(R):
    exec(compile(open(os.path.dirname(os.path.abspath(__file__))+'/patch_expo.py',encoding='utf-8').read(),'patch_expo.py','exec'))
