# Parte da Expo, executada por patch.py (usa le, poe, ed, pacote, N, R, PODS).
for n in ('EXCameraInterface','EXFaceDetectorManagerInterface'):
    for p in glob.glob(f'{N}/expo-modules-core/**/{n}.h',recursive=True):
        if '/prebuilds/' not in p: poe(p,re.sub(r'(?m)#if !TARGET_OS_TV$','#if !TARGET_OS_TV && !defined(__swift__)',le(p)))
p=R+'Core/Arguments/AnyArgument.swift'; poe(p,re.sub(r'(?ms)^extension CGFloat: AnyArgument \{\n.*?^\}\n','',le(p)))   # CGFloat e Double sao o mesmo tipo no motor
p=R+'Legacy/ModuleRegistryAdapter/EXModuleRegistryAdapter.m'; t=le(p)
if t and 'RCTBridgeModule.h' not in t: poe(p,t.replace('#import','#import <React/RCTBridgeModule.h>\n#import',1))
E=N+'/expo/ios/Expo/'
ed(E+'Fetch/NativeResponse.swift',('CFNetworkErrors.cfurlErrorFileDoesNotExist.rawValue','-1100'),('completionHandler: @escaping (URLRequest?) -> Void','completionHandler: @escaping @Sendable (URLRequest?) -> Void'))
ed(E+'Fetch/ExpoURLSessionTask.swift',('completionHandler: @escaping (URLRequest?) -> Void','completionHandler: @escaping @Sendable (URLRequest?) -> Void'))
ed(E+'ExpoAppSceneDelegate.swift',('from sceneOptions: UIScene.OpenURLOptions','from sceneOptions: UISceneOpenURLOptions'))
u=PODS+'/Headers/Public/ExpoFileSystem/ExpoFileSystem-umbrella.h'; t=le(u)
if t and 'NOMAC_URLP' not in t:
    P='NS_SWIFT_NAME(_NMURLSession%s) @protocol NSURLSession%s <%s> @end\n'
    open(os.path.realpath(u),'w').write('// NoMac: declaracoes Objective-C que o SDK do motor esconde do Swift\n#if defined(__swift__)\n#import <Foundation/Foundation.h>\n@class NSURLRequest, NSMutableURLRequest, NSURLResponse, NSHTTPURLResponse, NSURLSession, NSURLSessionConfiguration;\n'
     +''.join(f'#define NSURLSession{k}Task NSObject\n' for k in ('','Data','Upload','Download'))+'#ifndef NOMAC_URLP\n#define NOMAC_URLP\n'
     +P%('Delegate','Delegate','NSObject')+P%('TaskDelegate','TaskDelegate','NSURLSessionDelegate')+P%('DataDelegate','DataDelegate','NSURLSessionTaskDelegate')+P%('DownloadDelegate','DownloadDelegate','NSURLSessionTaskDelegate')+'#endif\n#endif\n'+t)
ed(R+'AppDelegates/ExpoAppDelegateSubscriberManager.swift',('requestedOrientation.intersection(result)','UIInterfaceOrientationMask(rawValue: UInt(requestedOrientation)).intersection(result)'))
ed(R+'Core/Logging/Logger.swift',('OperationQueue.current?.underlyingQueue?.label','OperationQueue.current?.name'))
ed(R+'Core/Views/SwiftUI/ScrollViewTouchCanceller.swift',('let recognizers = touch.gestureRecognizers,','let recognizers = touch.gestureRecognizers as? [UIGestureRecognizer],'))
ed(R+'Core/Views/SwiftUI/SystemMenuTouchGate.swift',('return touch.gestureRecognizers?.contains','return (touch.gestureRecognizers as? [UIGestureRecognizer])?.contains'))
ed(R+'Core/Views/SwiftUI/SwiftUIHostingView.swift',('    if safeAreaRegions != regions {\n      safeAreaRegions = regions\n    }\n','    _ = regions // NoMac: o motor nao tem safeAreaRegions\n'))
ed(R+'Utilities/ConstantsProvider.swift',('UIApplication.shared.statusBarFrame.size','CGSize(width: 1000, height: (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.windows.first?.safeAreaInsets.top ?? 0)'))
ed(R+'Core/AppContext.swift',('let trigger = { RCTTriggerReloadCommandListeners(reason) }','let trigger: @Sendable () -> Void = { RCTTriggerReloadCommandListeners(reason) }'))
ed(R+'DevTools/ExpoRequestInterceptorProtocol.swift',('  private static let sessionDelegate\n','  nonisolated(unsafe) private static let sessionDelegate\n'),('  override init(\n    request: URLRequest,','  required init(\n    request: URLRequest,'),('delegate.urlSession?(','delegate.urlSession('))
ed(R+'DevTools/URLSessionSessionDelegateProxy.swift',('delegate.urlSession?(','delegate.urlSession('),('NSObject, URLSessionDataDelegate {','NSObject, URLSessionDataDelegate, @unchecked Sendable {'),
   ('completionHandler: @escaping (URL','completionHandler: @escaping @Sendable (URL'),('#selector(URLSessionTaskDelegate.urlSession(_:task:didReceive:completionHandler:))','Selector(("URLSession:task:didReceiveChallenge:completionHandler:"))'),
   ('delegate: URLSessionDataDelegate) {\n    self.dispatch','delegate: URLSessionDataDelegate) {\n    nonisolated(unsafe) let delegate = delegate; nonisolated(unsafe) let task = task\n    self.dispatch'),
   ('removeDelegate(task: URLSessionTask) {\n    self','removeDelegate(task: URLSessionTask) {\n    nonisolated(unsafe) let task = task\n    self'))
p=R+'Core/Logging/PersistentFileLog.swift'; t=le(p)
if 'nonisolated(unsafe) let completionHandler' not in t:
    t=re.sub(r'(  public func (\w+)\([^\n]*completionHandler[^\n]*\{\n)',lambda m:m[1]+'    nonisolated(unsafe) let completionHandler = completionHandler\n'+('    nonisolated(unsafe) let filter = filter\n' if 'filter:' in m[1] else ''),t); poe(p,t)
p=R+'Core/Functions/AsyncFunctionDefinition.swift'; t=le(p)
if 'nonisolated(unsafe) let block' not in t:
    t=t.replace('    let maxRetryCount = 3\n','    let maxRetryCount = 3\n    nonisolated(unsafe) let block = block\n    nonisolated(unsafe) let arguments = arguments\n'); poe(p,t)
poe(R+'Utilities/Mutex.swift','''import Foundation
import UIKit
import SwiftUI

public final class Mutex<Value>: @unchecked Sendable {
  private var _value: Value
  private let _lock = NSLock()
  public init(_ initialValue: Value) { _value = initialValue }
  @discardableResult
  public func withLock<T>(_ body: (inout Value) throws -> T) rethrows -> T {
    _lock.lock()
    defer { _lock.unlock() }
    return try body(&_value)
  }
}

// NoMac: o que o SDK do motor ainda nao oferece ao Swift
extension NSArray: @retroactive Sequence {
  public func makeIterator() -> AnyIterator<Any> { var i = 0; return AnyIterator { defer { i += 1 }; return i < self.count ? self.object(at: i) : nil } }
}
extension NSDictionary: @retroactive Sequence {
  public func makeIterator() -> AnyIterator<(key: Any, value: Any)> {
    let keys = self.allKeys; var i = 0
    return AnyIterator { defer { i += 1 }; return i < keys.count ? (key: keys[i], value: self.object(forKey: keys[i]) as Any) : nil }
  }
}
extension String { public func appending(_ other: String) -> String { self + other } }
extension UIImage: @retroactive @unchecked Sendable {}
extension UIColor {
  convenience init(_ color: Color) {
    let c = color.resolve(in: EnvironmentValues())
    self.init(red: CGFloat(c.red), green: CGFloat(c.green), blue: CGFloat(c.blue), alpha: CGFloat(c.opacity))
  }
}
''')

F=pacote('expo-file-system')+'/ios/'
for f in [x for p in ('/expo*/ios','/@expo/*/ios','/expo/node_modules/*/ios','/expo/node_modules/@expo/*/ios') for x in glob.glob(N+p+'/**/*.swift',recursive=True)]:
    if '/expo-modules-core/' in f: continue
    t=open(f).read(); n=re.sub(r'((?:struct|class|protocol) \w+: (?:\w+, )*)Record\b',r'\1ExpoModulesCore.Record',t)
    n=n.replace('import MachO\n','import Foundation\n').replace('NSExceptionName.internalInconsistencyException','"NSInternalInconsistencyException"')
    if f.endswith('dom-webview/ios/DomWebView.swift'):
        n=n.replace('''  override var inputAccessoryView: UIView? {
    hidesInputAccessoryView ? nil : super.inputAccessoryView
  }
''','')
        n=n.replace('RCTConvert.nsurlRequest(source.toDictionary(appContext: appContext))','source.uri.flatMap({ URL(string: $0) }).map({ URLRequest(url: $0) })')
        n=n.replace('''    webView?.uiDelegate = nil
    webView?.navigationDelegate = nil
    webView?.scrollView.delegate = nil
    webView?.configuration.userContentController.removeAllScriptMessageHandlers()
''','''    if let w = webView, Thread.isMainThread {
      nonisolated(unsafe) let w = w
      MainActor.assumeIsolated {
        w.uiDelegate = nil
        w.navigationDelegate = nil
        w.scrollView.delegate = nil
        w.configuration.userContentController.removeAllScriptMessageHandlers()
      }
    }
''')
    if n!=t: open(f,"w").write(n)
ed(N+'/expo/ios/ExpoLoader/EXAppDelegatesLoader.m',('\n@import Expo;','\n// import Expo'))
ed(F+'FilePickingUtils.swift',(re.compile(r'(?<!")\bkUTTypeFolder\b(?!")'),'("public.folder" as CFString)'))
ed(F+'Legacy/NetworkingHelpers.swift',(re.compile(r'  if let identifier = UTType.*?\n  \}\n',re.S),'  if let type = UniformTypeIdentifiers.UTType(filenameExtension: attachment.pathExtension)?.preferredMIMEType { return type }\n'),(re.compile(r'import (Mobile)?CoreServices'),'import UniformTypeIdentifiers'))
ed(F+'Legacy/FileSystemLegacyModule.swift',(re.compile(r'delegate: (\w*[dD]ispatcher\w*)\b(?! as)'),r'delegate: \1 as Any as! URLSessionDelegate'))
t=le(F+'Legacy/Encoding.swift'); vals=dict(japaneseEUC=3,symbol=6,shiftJIS=8,isoLatin2=9,windowsCP1251=11,windowsCP1253=13,windowsCP1254=14,windowsCP1250=15,iso2022JP=21,macOSRoman=30,utf32BigEndian=0x98000100,utf32LittleEndian=0x9c000100)
n=re.sub(r'(return|=) \.(\w+)',lambda m:f'{m[1]} String.Encoding(rawValue: {vals[m[2]]})' if m[2] in vals else m[0],t)
if n!=t: poe(F+'Legacy/Encoding.swift',n)
p=F+'FileSystemDownloadTask.swift'; t=le(p)
t=re.sub(r'let resumeData = await task\.cancel\w*(\(byProducingResumeData:\))?\(\)','let resumeData: Data? = await withCheckedContinuation { c in task.cancel(byProducingResumeData: { d in c.resume(returning: d) }) }',t); poe(p,t)
ed(F+'FileSystemFile.swift',('while let chunk = try handle.read(upToCount: bufferSize), !chunk.isEmpty {','while let chunk = Optional(try handle.read(upToCount: bufferSize)) as? Data, !chunk.isEmpty {'))
ed(F+'FileSystemWatcher.swift',('{ [weak self, weak source] in\n        self?.handleEvent(flags: source?.data ?? [])','{ [weak self] in\n        self?.handleEvent(flags: source.data)'))
p=F+'Legacy/FileSystemLegacyModule.swift'; t=le(p)
t=re.sub(r'(\w+\??)\.register\((.+?), for: (\w+)\)',r'_ = \1.perform(Selector(("registerTaskDelegate:forTask:")), with: \2, with: \3)',t); poe(p,t)
ed(F+'Legacy/FileSystemLegacyModule.swift',('taskHandlersManager.downloadTask(forId: id) else','taskHandlersManager.downloadTask(forId: id) as? URLSessionDownloadTask else'),
 ('let resumeData = await task.cancelByProducingResumeData()','let resumeData: Data? = await withCheckedContinuation { c in task.cancel(byProducingResumeData: { d in c.resume(returning: d) }) }'),
 ('taskHandlersManager.task(forId: id)?.cancel()','(taskHandlersManager.task(forId: id) as? URLSessionTask)?.cancel()'))
ed(F+'Legacy/FileSystemLegacyModule.swift',('taskHandlersManager.register(task, uuid: uuid)','taskHandlersManager.registerTask(task, uuid: uuid)'))
G=pacote('expo-font')+'/ios/'
ed(G+'FontUtilsRecords.swift',('var color: Color = .black','var color: UIColor = .black'))
ed(G+'FontUtilsModule.swift',('.foregroundColor: UIColor(options.color)','.foregroundColor: options.color'))
ed(G+'FontUtils.swift',('CTFontDescriptorCopyAttribute(descriptor, kCTFontVariationAxesAttribute) as? [Any]','CTFontCopyVariationAxes(CTFontCreateWithFontDescriptor(descriptor, 0, nil)) as? [Any]'))
ed(F+'Legacy/EXFileSystemAssetLibraryHandler.m',('return [PHAsset fetchAssetsWithALAssetURLs:@[url] options:nil];','return nil; // NoMac: API antiga ausente no motor'))
ed(pacote('expo-modules-autolinking')+'/build/platforms/apple/apple.js',("if (process.platform !== 'darwin') {","if (!['darwin', 'linux'].includes(process.platform)) {"))
B=pacote('expo-audio')+'/ios/'
ed(B+'AudioTapProcessor.h',('#import <AVFoundation/AVFoundation.h>\n','#import <AVFoundation/AVFoundation.h>\n#import <AudioToolbox/AudioToolbox.h>\n'))
poe(B+'AudioTapProcessor.m','''#import "AudioTapProcessor.h"
// NoMac: o motor não entrega as amostras do som em reprodução (MTAudioProcessingTap); tocar áudio não depende disto.
@implementation AudioTapProcessor
- (instancetype)initWithPlayer:(AVPlayer *)player { if ((self = [super init])) { _player = player; } return self; }
- (BOOL)isTapInstalled { return NO; }
- (BOOL)installTap { return NO; }
- (void)uninstallTap {}
- (void)invalidate {}
@end
''')
ed(B+'AudioModule.swift',('{ (player, rate: Double, pitch','{ (player: AudioPlayer, rate: Double, pitch'),('insert(.allowBluetoothHFP)','insert(.allowBluetooth)'))
ed(B+'AudioModule.swift',('audioTimePitchAlgorithm = player.pitchCorrectionQuality\n','audioTimePitchAlgorithm = player.pitchCorrectionQuality.rawValue\n'))
ed(B+'AudioModule.swift',('audioTimePitchAlgorithm = .varispeed\n','audioTimePitchAlgorithm = AVAudioTimePitchAlgorithm.varispeed.rawValue\n'))
ed(B+'AudioPlayer.swift',('= item.currentDate()','= item.currentDate'))
ed(B+'AudioStreamFileWriter.swift',('= try handle.read(upToCount: 4), existing','= Optional(try handle.read(upToCount: 4)) as? Data, existing'))
ed(B+'AudioUtils.swift',('? AVEncoderAudioQualityForVBRKey :','? "AVEncoderQualityForVBRKey" :'),('[.tracks, .duration]','["tracks", "duration"]'))
ed(pacote('expo-device')+'/ios/DeviceModule.swift',(re.compile(r'  case UIUserInterfaceIdiom\.tv:\n[^\n]*\n'),''),('String(bytesNoCopy: &buildBuffer, length: bufferSize - 1, encoding: .utf8, freeWhenDone: false)','String(decoding: buildBuffer.prefix(bufferSize - 1), as: UTF8.self)'),(re.compile(r'  guard let archRaw = NXGetLocalArchInfo.*?\n  \}\n  return [^\n]*\n',re.S),'  return ["arm64e"]\n'))
ed(pacote('expo-glass-effect')+'/ios/GlassView.swift',('UIView.animate(animations: applyEffect)','UIView.animate(withDuration: 0.5, animations: applyEffect)'))
ed(pacote('expo-image-picker')+'/ios/UIImagePickerControllerExtentsion.swift',('import ObjectiveC.runtime\n','import ObjectiveC\n'))
L=pacote('expo-image-picker')+'/ios/'
ed(L+'ImageUtils.swift',('fetchAssets(withALAssetURLs: [imageUrl], options: nil)','fetchAssets(withLocalIdentifiers: [], options: nil)'),(re.compile(r'\A(?!import CoreImage)'),'import CoreImage\n'))
ed(L+'MediaHandler.swift',('PHAssetResource.assetResources(for: livePhoto)','[PHAssetResource]() // NoMac: o motor nao abre as partes de uma Live Photo'),('asset?.contentType ?? UTType(','UTType('),('      resource.contentType\n','      UTType(resource.uniformTypeIdentifier)\n'))
ed(L+'VideoUtils.swift',('await AVAssetExportSession.compatibility(ofExportPreset: preset, with: asset, outputFileType: outputFileType)','await withCheckedContinuation { c in AVAssetExportSession.determineCompatibility(ofExportPreset: preset, with: asset, outputFileType: outputFileType) { c.resume(returning: $0) } }'))
X=pacote('expo-router')+'/ios/'
ed(X+'LinkPreview/LinkZoomTransition.swift',('            return sourceInfo.alignment\n','            return sourceInfo.alignment ?? .null\n'))
ed(X+'LinkPreview/LinkPreviewPathWalker.swift',('return (view.value(forKey: Self.activityStateName) as? NSNumber)?.intValue','let estado = view.value(forKey: Self.activityStateName) as? NSNumber\n    return estado.map { Int($0.doubleValue) }'))
p=X+'LinkPreview/LinkZoomTransition.swift'; t=le(p); i=t.find('options.alignmentRectProvider = { context in')
if i>=0 and 'return .null' not in t: poe(p,t[:i]+t[i:].replace('            return nil\n','            return .null\n',1))
p=X+'ExpoHeadModule.swift'; t=le(p)
if t and 'nomacAtributos' not in t: poe(p,t.replace('kUTTypeText as String','"public.text"')+'''
// NoMac: o motor ainda nao liga a atividade a busca do sistema
nonisolated(unsafe) private var nomacAtributos: UInt8 = 0
extension NSUserActivity {
  fileprivate var contentAttributeSet: CSSearchableItemAttributeSet? {
    get { objc_getAssociatedObject(self, &nomacAtributos) as? CSSearchableItemAttributeSet }
    set { objc_setAssociatedObject(self, &nomacAtributos, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
  }
}
''')
ed(pacote('expo-secure-store')+'/ios/SecureStoreExceptions.swift',(re.compile(r'\Aimport ExpoModulesCore\n(?!import Security)'),'import ExpoModulesCore\nimport Security\n'),('case errSecOpWr:','case -49:'))
p=pacote('expo-web-browser')+'/ios/WebAuthSession.swift'; t=le(p)
if t and 'assumeIsolated' not in t:      # a Expo ja chama tudo daqui na fila principal
    t=re.sub(r'(?ms)^      self\.authSession = (ASWebAuthenticationSession\(.*?^      \))',r'      self.authSession = MainActor.assumeIsolated { \1 }',t)
    t=t.replace('let completionHandler: ASWeb','nonisolated(unsafe) let completionHandler: ASWeb')
    t=t.replace('    self.authSession?.prefers','    let sessao = self.authSession\n    MainActor.assumeIsolated {\n    sessao?.prefers').replace('self.authSession?.additional','sessao?.additional')
    t=t.replace('options.additionalHeaderFields\n    }\n  }\n','options.additionalHeaderFields\n    }\n    }\n  }\n')
    t=t.replace('    authSession?.presentationContextProvider = presentationContextProvider\n    guard authSession?.start() == true else {','    let sessao = authSession, provedor = presentationContextProvider\n    let abriu = MainActor.assumeIsolated { sessao?.presentationContextProvider = provedor; return sessao?.start() == true }\n    guard abriu else {')
    t=t.replace('    authSession?.cancel()\n','    let sessao = authSession\n    MainActor.assumeIsolated { sessao?.cancel() }\n'); poe(p,t)

Q=pacote('expo-notifications')+'/ios/ExpoNotifications/'
ed(Q+'Notifications/Handler/SingleNotificationHandlerTask.swift',('Timer.scheduledTimer(timeInterval: 3, target: self, selector: #selector(timeout), userInfo: nil, repeats: false)','Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in self?.timeout() }'))
ed(Q+'Notifications/NotificationRecords.swift',(re.compile(r'= ((?:\w+\.)*\w+)\?\.intValue'),r'= \1.map { Int($0.doubleValue) }'))
ed(Q+'Permissions/ExpoNotificationsPermissionsRequester.swift',('catch let error as UNError where error.code == .notificationsNotAllowed','catch let error as NSError where error.domain == UNErrorDomain && error.code == 1'))
ed(Q+'ServerRegistration/ServerRegistrationModule.swift',('= input.fastestEncoding','= String.Encoding.utf8'),(re.compile(r'(?m)^import UIKit\n(?!import Security)'),'import UIKit\nimport Security\n'))

J=pacote('expo-image')+'/ios/'
ed(J+'Loaders/PhotoLibraryAssetLoader.swift',('    let operation = PhotoLibraryAssetLoaderOperation()\n\n','    nonisolated(unsafe) let operation = PhotoLibraryAssetLoaderOperation()\n    nonisolated(unsafe) let completedBlock = completedBlock\n    nonisolated(unsafe) let progressBlock = progressBlock\n    nonisolated(unsafe) let context = context\n\n'))
ed(J+'Utils/SVGVariables.swift',('data.range(of: Data("var(".utf8)) != nil','String(decoding: data, as: UTF8.self).contains("var(")'))
ed(J+'Utils/Thumbhash.swift',('CGAffineTransform(1, 0, 0, -1, 0, CGFloat(h))','CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: CGFloat(h))'))

# Bibliotecas de outros autores usadas por quase todo app Expo
p=PODS+'/SDWebImage/SDWebImage/Core/SDWebImageCompat.h'; t=le(p)
if t and 'NoMac' not in t: poe(p,'''// NoMac: classes que o SDK do motor esconde do Swift
#if defined(__swift__)
#import <Foundation/Foundation.h>
@class NSURLRequest, NSMutableURLRequest, NSURLResponse, NSHTTPURLResponse, NSURLCredential, NSURLSession, NSURLSessionConfiguration, NSURLSessionTask, NSURLSessionDataTask, NSURLSessionTaskMetrics;
#endif
'''+t)
for h in glob.glob(PODS+'/SDWebImage/SDWebImage/Core/*.h'):
    t=le(h)
    if '#if defined(__swift__)' in t: continue
    t=re.sub(r'(?m)^(@property *\([^)]*)strong([^)]*\) *dispatch_queue(?:_attr)?_t.*)$',r'#if defined(__swift__)\n\1assign\2\n#else\n\1strong\2\n#endif',t)
    poe(h,re.sub(r'(?m)^(@protocol \w+ <.*)NSURLSessionTaskDelegate, NSURLSessionDataDelegate>(.*)$',r'#if defined(__swift__)\n\1NSObject>\2\n#else\n\g<0>\n#endif',t))
for h in ('SDImageTransformer.h','UIImage+Transform.h'):
    ed(PODS+'/SDWebImage/SDWebImage/Core/'+h,('#import "SDWebImageCompat.h"\n','#import "SDWebImageCompat.h"\n#import <CoreImage/CoreImage.h>\n'))
ed(PODS+'/SDWebImage/SDWebImage/Core/SDWebImageDownloaderOperation.m',('[NSURLCredential credentialForTrust:challenge.protectionSpace.serverTrust]','nil'))   # so vale ao aceitar certificado invalido
ed(N+'/react-native-worklets/Common/cpp/worklets/WorkletRuntime/HermesProfiling.cpp',('  std::filesystem::path dir = std::filesystem::temp_directory_path();\n  return (dir / oss.str()).string();','  return "/tmp/" + oss.str();'))
# o UIView do motor ja tem contentMode, de outro tipo; no iPhone o WebView guarda o seu
if '@synthesize contentMode' not in le(N+'/react-native-webview/apple/RNCWebViewImpl.m'): ed(N+'/react-native-webview/apple/RNCWebViewImpl.m',(re.compile(r'(@implementation RNCWebViewImpl\n\{[\s\S]*?\n\}\n)'),r'\1@synthesize contentMode = _contentMode;\n'))
# traco de cor unica: o recorte pelo contorno (que so serve ao degrade) deixava a borda serrilhada
ed(N+'/react-native-svg/apple/RNSVGRenderable.mm',('    if (!fillColor) {\n      CGContextAddPath(context, path);\n      CGContextReplace','    if (!fillColor && self.stroke.class != RNSVGBrush.class && self.stroke.class != NSClassFromString(@"RNSVGSolidColorBrush")) {\n      CGContextAddPath(context, path);\n      CGContextReplace'))
S=N+'/react-native-screens/ios/'
ed(S+'utils/RNSDefines.h',(re.compile(r'(#define RNS_UITAB_API_SDK_AVAILABLE) \(.*'),r'\1 0 // NoMac: o motor nao tem UIViewController.tab'))
# no iOS estas propriedades ficam numa categoria da UIView e por isso ganham variavel propria
ed(S+'tabs/host/RNSTabBarController.mm',('#if RNS_IPHONE_OS_VERSION_AVAILABLE(27_0) &&','#if RNS_UITAB_API_SDK_AVAILABLE && RNS_IPHONE_OS_VERSION_AVAILABLE(27_0) &&'))
for f,c,q in (('RNSScreenStackHeaderConfig.mm','RNSScreenStackHeaderConfig','backgroundColor'),('gamma/stack/header/RNSStackHeaderConfigComponentView.mm','RNSStackHeaderConfigComponentView','hidden')):
    t=le(S+f)
    if t and f'@synthesize {q} ' not in t: poe(S+f,re.sub(r'(?ms)^(@implementation '+c+r'\b[^\n{]*(?:\{.*?^\})?\n)',rf'\1@synthesize {q} = _{q};\n',t,count=1))
