"""Generate the ordinary offline Xcode project, or an additional project with Google's test-ad SDKs."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = 'PenguinPaths'
TEST = 'PenguinPathsTests'
SOURCES = ['App.swift', 'StoreCoordinator.swift', 'InterstitialController.swift']
TESTS = ['StoreTests.swift', 'GameHostTests.swift']
GMA_URL = 'https://github.com/googleads/swift-package-manager-google-mobile-ads.git'
UMP_URL = 'https://github.com/googleads/swift-package-manager-google-user-messaging-platform.git'
GMA_VERSION = '12.14.0'
UMP_VERSION = '3.1.0'
DEMO_APP = 'ca-app-pub-3940256099942544~1458002511'
DEMO_UNIT = 'ca-app-pub-3940256099942544/4411468910'

def uid(s): return hashlib.sha256(s.encode()).hexdigest()[:24].upper()
def po(value, depth=0):
    tab='\t'*depth
    if isinstance(value,dict):
        return '{\n'+''.join(tab+'\t'+json.dumps(str(k))+' = '+po(v,depth+1)+';\n' for k,v in value.items())+tab+'}'
    if isinstance(value,list):return '(\n'+''.join(tab+'\t'+po(v,depth+1)+',\n' for v in value)+tab+')'
    return json.dumps(str(value),ensure_ascii=False)

def generate(with_ads):
    name = APP + ('TestAds' if with_ads else '')
    project = ROOT/(name+'.xcodeproj')
    scheme_dir=project/'xcshareddata/xcschemes';scheme_dir.mkdir(parents=True,exist_ok=True)
    objs={}
    def put(key,isa,**props):
        ident=uid(key);assert ident not in objs
        objs[ident]={'isa':isa,**props};return ident
    def ref(path,ft,compiled=False):
        props={'path':path,'sourceTree':'BUILT_PRODUCTS_DIR' if compiled else '<group>'}
        props['explicitFileType' if compiled else 'lastKnownFileType']=ft
        if compiled: props['includeInIndex']='0'
        return put('ref:'+path,'PBXFileReference',**props)
    def group(key,children,path=None):
        props={'children':children,'sourceTree':'<group>'}
        if path:props['path']=path
        else:props['name']=key
        return put('group:'+key,'PBXGroup',**props)
    def build(phase,key,f):
        return put('member:'+phase+':'+key,'PBXBuildFile',fileRef=f)
    def phase(key,kind,files):
        return put('phase:'+key,kind,buildActionMask='2147483647',files=files,runOnlyForDeploymentPostprocessing='0')
    def conf(key,config,settings,base=None):
        props={'buildSettings':settings,'name':config}
        if base:props['baseConfigurationReference']=base
        return put('config:'+key+config,'XCBuildConfiguration',**props)
    def configs(key,items):
        return put('configs:'+key,'XCConfigurationList',buildConfigurations=items,defaultConfigurationIsVisible='0',defaultConfigurationName='Release')
    apprefs=[ref(s,'sourcecode.swift') for s in SOURCES]
    icon=ref('Assets.xcassets','folder.assetcatalog'); html=ref('index.html','text.html')
    ip=ref('Info.plist','text.plist.xml');privacy=ref('PrivacyInfo.xcprivacy','text.xml')
    local=ref('LocalProducts.storekit','text');debug=ref('Debug.xcconfig','text.xcconfig');release=ref('Release.xcconfig','text.xcconfig')
    cr=[debug,release,local]
    if with_ads:
        debug=ref('GoogleTest-Debug.xcconfig','text.xcconfig');release=ref('GoogleTest-Release.xcconfig','text.xcconfig')
        cr += [debug,release,ref('GoogleTest-Info.plist','text.plist.xml')]
    testrefs=[ref(s,'sourcecode.swift') for s in TESTS]
    product=ref(APP+'.app','wrapper.application',True);testProduct=ref(TEST+'.xctest','wrapper.cfbundle',True)
    products=group('Products',[product,testProduct])
    base=group('Project',[group('Application',apprefs+[html,icon,ip,privacy],APP),group('Configuration',cr,'Configuration'),
                          group('Tests',testrefs,'Tests'),products])
    mainPhases=[phase('appsrc','PBXSourcesBuildPhase',[build('appsrc',s,r) for s,r in zip(SOURCES,apprefs)])]
    packages=[];productsPk=[];linked=[]
    if with_ads:
        for pkg,repo,version in [('GoogleMobileAds',GMA_URL,GMA_VERSION),('GoogleUserMessagingPlatform',UMP_URL,UMP_VERSION)]:
            remote=put('remote:'+pkg,'XCRemoteSwiftPackageReference',repositoryURL=repo,requirement={'kind':'exactVersion','version':version});packages.append(remote)
            dep=put('pkg:'+pkg,'XCSwiftPackageProductDependency',package=remote,productName=pkg);productsPk.append(dep)
            linked.append(put('link:'+pkg,'PBXBuildFile',productRef=dep))
    mainPhases += [phase('appfw','PBXFrameworksBuildPhase',linked),phase('appres','PBXResourcesBuildPhase',
                     [build('asset','icons',icon),build('asset','html',html),build('asset','privacy',privacy)])]
    testPhases=[phase('tstsrc','PBXSourcesBuildPhase',[build('testsrc',s,r) for s,r in zip(TESTS,testrefs)]),
                phase('tstfw','PBXFrameworksBuildPhase',[]),phase('tstres','PBXResourcesBuildPhase',[build('testasset','storekit',local)])]
    pc=[];ac=[];tc=[]
    for cfg in ['Debug','Release']:
        is_debug=cfg=='Debug'
        common={'ALWAYS_SEARCH_USER_PATHS':'NO','CLANG_ENABLE_MODULES':'YES','CLANG_ENABLE_OBJC_ARC':'YES','SDKROOT':'iphoneos',
                'IPHONEOS_DEPLOYMENT_TARGET':'16.0','SWIFT_VERSION':'5.0','DEBUG_INFORMATION_FORMAT':'dwarf' if is_debug else 'dwarf-with-dsym',
                'SWIFT_OPTIMIZATION_LEVEL':'-Onone' if is_debug else '-O','ENABLE_TESTABILITY':'YES' if is_debug else 'NO',
                'SWIFT_ACTIVE_COMPILATION_CONDITIONS':'DEBUG $(inherited)' if is_debug else '$(inherited)',
                'VALIDATE_PRODUCT':'NO' if is_debug else 'YES'}
        pc.append(conf('project',cfg,common))
        app_settings={'PRODUCT_NAME':APP,'PRODUCT_MODULE_NAME':APP,'MARKETING_VERSION':'0.24.0','CURRENT_PROJECT_VERSION':'24',
                      'INFOPLIST_FILE':'Configuration/GoogleTest-Info.plist' if with_ads else 'PenguinPaths/Info.plist',
                      'CODE_SIGN_STYLE':'Automatic','TARGETED_DEVICE_FAMILY':'1','SWIFT_EMIT_LOC_STRINGS':'NO',
                      'ASSETCATALOG_COMPILER_APPICON_NAME':'AppIcon','LD_RUNPATH_SEARCH_PATHS':['$(inherited)','@executable_path/Frameworks'],
                      'SUPPORTED_PLATFORMS':'iphoneos iphonesimulator','SUPPORTS_MACCATALYST':'NO'}
        if with_ads:app_settings['OTHER_LDFLAGS']=['$(inherited)','-ObjC']
        ac.append(conf('app',cfg,app_settings,debug if is_debug else release))
        tc.append(conf('test',cfg,{'PRODUCT_NAME':TEST,'PRODUCT_BUNDLE_IDENTIFIER':'org.example.penguinpaths.localtests',
                                    'CODE_SIGN_STYLE':'Automatic','TARGETED_DEVICE_FAMILY':'1','GENERATE_INFOPLIST_FILE':'YES',
                                    'TEST_HOST':'$(BUILT_PRODUCTS_DIR)/PenguinPaths.app/PenguinPaths','BUNDLE_LOADER':'$(TEST_HOST)',
                                    'LD_RUNPATH_SEARCH_PATHS':['$(inherited)','@executable_path/Frameworks','@loader_path/Frameworks'],
                                    'SUPPORTED_PLATFORMS':'iphoneos iphonesimulator','SUPPORTS_MACCATALYST':'NO'}))
    app=put('target:app','PBXNativeTarget',buildConfigurationList=configs('app',ac),buildPhases=mainPhases,buildRules=[],dependencies=[],
            name=APP,productName=APP,productReference=product,packageProductDependencies=productsPk,productType='com.apple.product-type.application')
    proxy=put('hostproxy','PBXContainerItemProxy',containerPortal=uid('project'),proxyType='1',remoteGlobalIDString=app,remoteInfo=APP)
    td=put('hostdep','PBXTargetDependency',target=app,targetProxy=proxy)
    test=put('target:test','PBXNativeTarget',buildConfigurationList=configs('test',tc),buildPhases=testPhases,buildRules=[],dependencies=[td],
             name=TEST,productName=TEST,productReference=testProduct,productType='com.apple.product-type.bundle.unit-test')
    root=put('project','PBXProject',attributes={'BuildIndependentTargetsInParallel':'YES','LastSwiftUpdateCheck':'1600','LastUpgradeCheck':'1600',
             'TargetAttributes':{app:{'CreatedOnToolsVersion':'16.0','SystemCapabilities':{'com.apple.InAppPurchase':{'enabled':'1'}}},
                                 test:{'CreatedOnToolsVersion':'16.0','TestTargetID':app}}},buildConfigurationList=configs('project',pc),
             compatibilityVersion='Xcode 14.0',developmentRegion='en',hasScannedForEncodings='0',knownRegions=['en','Base'],
             mainGroup=base,packageReferences=packages,productRefGroup=products,projectDirPath='',projectRoot='',targets=[app,test])
    (project/'project.pbxproj').write_text('// !$*UTF8*$!\n'+po({'archiveVersion':1,'classes':{},'objectVersion':56,'objects':objs,'rootObject':root})+'\n')
    def mkparent(parent,key,**args):return ET.SubElement(parent,key,{k:str(v) for k,v in args.items()})
    def br(parent,ident,productname,blueprint):
        return mkparent(parent,'BuildableReference',BuildableIdentifier='primary',BlueprintIdentifier=ident,BuildableName=productname,BlueprintName=blueprint,ReferencedContainer='container:'+project.name)
    for local_test in [True,False]:
        title=('Penguin Paths Test Ads' if with_ads else 'Penguin Paths Local') if local_test else 'Penguin Paths Release'
        cfg='Debug' if local_test else 'Release'
        sc=ET.Element('Scheme',LastUpgradeVersion='1600',version='1.7')
        be=mkparent(mkparent(mkparent(sc,'BuildAction',parallelizeBuildables='YES',buildImplicitDependencies='YES'),'BuildActionEntries'),'BuildActionEntry',buildForTesting='YES',buildForRunning='YES',buildForProfiling='YES',buildForArchiving='YES',buildForAnalyzing='YES')
        br(be,app,APP+'.app',APP)
        ta=mkparent(sc,'TestAction',buildConfiguration='Debug',selectedDebuggerIdentifier='Xcode.DebuggerFoundation.Debugger.LLDB',selectedLauncherIdentifier='Xcode.DebuggerFoundation.Launcher.LLDB',shouldUseLaunchSchemeArgsEnv='YES')
        tr=mkparent(mkparent(ta,'Testables'),'TestableReference',skipped='NO',parallelizable='NO');br(tr,test,TEST+'.xctest',TEST)
        la=mkparent(sc,'LaunchAction',buildConfiguration=cfg,selectedDebuggerIdentifier='Xcode.DebuggerFoundation.Debugger.LLDB',selectedLauncherIdentifier='Xcode.DebuggerFoundation.Launcher.LLDB',launchStyle='0',useCustomWorkingDirectory='NO',ignoresPersistentStateOnLaunch='NO',debugDocumentVersioning='YES',debugServiceExtension='internal',allowLocationSimulation='YES')
        br(mkparent(la,'BuildableProductRunnable',runnableDebuggingMode='0'),app,APP+'.app',APP)
        if local_test:mkparent(la,'StoreKitConfigurationFileReference',identifier='../../Configuration/LocalProducts.storekit')
        pa=mkparent(sc,'ProfileAction',buildConfiguration='Release',shouldUseLaunchSchemeArgsEnv='YES',savedToolIdentifier='',useCustomWorkingDirectory='NO',debugDocumentVersioning='YES')
        br(mkparent(pa,'BuildableProductRunnable',runnableDebuggingMode='0'),app,APP+'.app',APP)
        mkparent(sc,'AnalyzeAction',buildConfiguration='Debug');mkparent(sc,'ArchiveAction',buildConfiguration='Release',revealArchiveInOrganizer='YES')
        ET.indent(sc,space='   ');ET.ElementTree(sc).write(scheme_dir/(title+'.xcscheme'),encoding='UTF-8',xml_declaration=True)
    return project

def google_settings():
    c=ROOT/'Configuration'
    info=plistlib.loads((ROOT/'PenguinPaths/Info.plist').read_bytes())
    info.update({'PuhingAdsEnabled':'$(PUHING_ADS_ENABLED)','GADApplicationIdentifier':'$(PUHING_ADMOB_APP_ID)',
                 'PuhingInterstitialUnit':'$(PUHING_INTERSTITIAL_UNIT)','GADDelayAppMeasurementInit':True,
                 'SKAdNetworkItems':[{'SKAdNetworkIdentifier':i} for i in json.loads((c/'Google-SKAdNetworkIDs.json').read_text())]})
    (c/'GoogleTest-Info.plist').write_bytes(plistlib.dumps(info))
    for configuration in ['Debug','Release']:
        enabled=configuration=='Debug'
        (c/('GoogleTest-'+configuration+'.xcconfig')).write_text(
            '#include "'+configuration+'.xcconfig"\n// Google public test identifiers.\n'
            +'PUHING_ADS_ENABLED = '+('YES' if enabled else 'NO')+'\nPUHING_ADMOB_APP_ID = '+DEMO_APP
            +'\nPUHING_INTERSTITIAL_UNIT = '+(DEMO_UNIT if enabled else '')+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--google-test-ads',action='store_true')
    args=parser.parse_args()
    if args.google_test_ads:google_settings()
    print(generate(args.google_test_ads))
