package dev.puhinggames.penguinpaths.storetest;

import android.util.Base64;
import com.android.billingclient.api.*;
import com.google.android.gms.ads.*;
import com.google.android.gms.ads.interstitial.*;
import com.google.android.ump.*;
import org.json.JSONException;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.*;

final class StoreAdapter {
    // Google's public Android interstitial test unit. The project accepts no ad-unit override.
    private static final String TEST_AD_UNIT = "ca-app-pub-3940256099942544/1033173712";
    private final StoreActivity host;
    private final boolean billingEnabled = BuildConfig.DEBUG && !BuildConfig.TEST_PRODUCT.isEmpty() && !BuildConfig.PLAY_PUBLIC_KEY.isEmpty();
    private final boolean adsEnabled = BuildConfig.DEBUG && BuildConfig.TEST_ADS;
    private BillingClient billing;
    private ProductDetails product;
    private ConsentInformation consent;
    private InterstitialAd ad;
    private boolean connecting, querying, loadingAd, adsStarted, closed, privacyForm, stale;
    private int lifecycle;
    private final List<String> waiting = new ArrayList<>();
    private final Set<String> acknowledging = new HashSet<>();
    private String status = "unknown", purchaseId;

    StoreAdapter(StoreActivity host) {
        this.host = host;
        if (billingEnabled) {
            billing=BillingClient.newBuilder(host)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection().setListener((r,items)->host.runOnUiThread(()->updated(r))).build();
        } else if (adsEnabled) {
            // Explicit sample-ads debug session with no storefront. No purchase or entitlement is granted.
            status="free";
        }
        if (adsEnabled) {
            consent=UserMessagingPlatform.getConsentInformation(host);
            consent.requestConsentInfoUpdate(host,new ConsentRequestParameters.Builder().build(),
                ()->UserMessagingPlatform.loadAndShowConsentFormIfRequired(host,error->{startAdsIfAllowed();send(null,"ok");}),
                error->{startAdsIfAllowed();send(null,"unavailable");});
        }
    }
    void request(String id,String action) {
        if(closed)return;
        switch(action) {
            case "restore": if(billingEnabled) query(id);else send(id,"unavailable");break;
            case "status": query(id);break;
            case "buy": buy(id);break;
            case "ad": showAd(id);break;
            case "privacy":
                if(consent==null || !privacyRequired() || privacyForm){send(id,"unavailable");break;}
                privacyForm=true;ad=null;
                UserMessagingPlatform.showPrivacyOptionsForm(host,e->{privacyForm=false;startAdsIfAllowed();send(id,e==null?"ok":"unavailable");});break;
            default:send(id,"unavailable");
        }
    }
    void refresh(){query(null);}
    private void query(String id) {
        if(closed)return;
        if(!billingEnabled) {send(id,adsEnabled?"ok":"unavailable");return;}
        if(id!=null)waiting.add(id);
        if(!billing.isReady()){
            if(connecting)return;
            connecting=true;
            billing.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult r) { host.runOnUiThread(()->{
                    if(closed)return;connecting=false;
                    if(r.getResponseCode()==BillingClient.BillingResponseCode.OK)query(null);
                    else {status="unknown";product=null;finishQueries("unavailable");}
                });}
                @Override public void onBillingServiceDisconnected() { host.runOnUiThread(()->{
                    if(closed)return;connecting=false;querying=false;lifecycle++;status="unknown";product=null;ad=null;
                    finishQueries("unavailable");
                });}
            });
            return;
        }
        if(querying){stale=true;return;}
        querying=true;stale=false;
        int cycle=++lifecycle;
        QueryPurchasesParams purchases=QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build();
        billing.queryPurchasesAsync(purchases,(response,list)->host.runOnUiThread(()->{
            if(closed || lifecycle!=cycle)return;
            if(response.getResponseCode()!=BillingClient.BillingResponseCode.OK){status="unknown";product=null;finishQueries("unavailable");return;}
            status="free";
            for(Purchase p:list){
                if(!p.getProducts().contains(BuildConfig.TEST_PRODUCT))continue;
                if(!p.getPackageName().equals(host.getPackageName())){status="unknown";continue;}
                if(p.getPurchaseState()==Purchase.PurchaseState.PENDING){if(!status.equals("owned"))status="pending";continue;}
                if(p.getPurchaseState()!=Purchase.PurchaseState.PURCHASED || !verified(p)){status="unknown";continue;}
                status="owned";acknowledge(p);break;
            }
            if(!status.equals("free"))ad=null;
            QueryProductDetailsParams.Product q=QueryProductDetailsParams.Product.newBuilder().setProductId(BuildConfig.TEST_PRODUCT).setProductType(BillingClient.ProductType.INAPP).build();
            billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(q)).build(),(r,details)->host.runOnUiThread(()->{
                if(closed || lifecycle!=cycle)return;
                product=null;
                if(r.getResponseCode()==BillingClient.BillingResponseCode.OK)for(ProductDetails d:details.getProductDetailsList())
                    if(d.getProductId().equals(BuildConfig.TEST_PRODUCT)){product=d;break;}
                startAdsIfAllowed();
                finishQueries(status.equals("unknown")?"unavailable":"ok");
            }));
        }));
    }
    private boolean verified(Purchase p) {
        try {
            PublicKey key=KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Base64.decode(BuildConfig.PLAY_PUBLIC_KEY,Base64.DEFAULT)));
            Signature signature=Signature.getInstance("SHA1withRSA");
            signature.initVerify(key);signature.update(p.getOriginalJson().getBytes(StandardCharsets.UTF_8));
            return signature.verify(Base64.decode(p.getSignature(),Base64.DEFAULT));
        }catch(Exception e){return false;}
    }
    private void acknowledge(Purchase p){
        String token=p.getPurchaseToken();
        if(p.isAcknowledged()||!acknowledging.add(token))return;
        billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(),
            r->host.runOnUiThread(()->acknowledging.remove(token)));
    }
    private void finishQueries(String outcome) {
        querying=false;
        if(stale && billing.isReady()){stale=false;query(null);return;}
        for(String id:new ArrayList<>(waiting))send(id,outcome);
        waiting.clear();send(null,outcome);
    }
    private ProductDetails.OneTimePurchaseOfferDetails offer() {
        if(product==null)return null;
        List<ProductDetails.OneTimePurchaseOfferDetails> offers=product.getOneTimePurchaseOfferDetailsList();
        return offers==null || offers.isEmpty()?null:offers.get(0);
    }
    private void buy(String id) {
        ProductDetails.OneTimePurchaseOfferDetails offer=offer();
        if(!billingEnabled || !billing.isReady() || !status.equals("free") || offer==null || purchaseId!=null){send(id,"unavailable");return;}
        BillingFlowParams.ProductDetailsParams.Builder line=BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product);
        String token=offer.getOfferToken();
        if(token!=null && !token.isEmpty())line.setOfferToken(token);
        purchaseId=id;
        BillingResult result=billing.launchBillingFlow(host,BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(line.build())).build());
        if(result.getResponseCode()!=BillingClient.BillingResponseCode.OK)updated(result);
    }
    private void updated(BillingResult result) {
        if(closed)return;
        String id=purchaseId;purchaseId=null;
        switch(result.getResponseCode()){
            case BillingClient.BillingResponseCode.OK:
            case BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED: query(id);break;
            case BillingClient.BillingResponseCode.USER_CANCELED:send(id,"cancelled");break;
            default: send(id,"unavailable");query(null);
        }
    }
    private boolean privacyRequired(){return consent!=null&&consent.getPrivacyOptionsRequirementStatus()==ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;}
    private boolean adEligible(){return !closed && adsEnabled && !privacyForm && consent!=null && consent.canRequestAds() && status.equals("free");}
    private void startAdsIfAllowed(){
        if(!adEligible())return;
        if(!adsStarted){adsStarted=true;MobileAds.initialize(host,s->host.runOnUiThread(this::loadAd));}
        else loadAd();
    }
    private void loadAd(){
        if(!adEligible() || loadingAd || ad!=null)return;
        loadingAd=true;
        InterstitialAd.load(host,TEST_AD_UNIT,new AdRequest.Builder().build(),new InterstitialAdLoadCallback(){
            @Override public void onAdLoaded(InterstitialAd loaded){loadingAd=false;if(adEligible())ad=loaded;send(null,"ok");}
            @Override public void onAdFailedToLoad(LoadAdError error){loadingAd=false;ad=null;send(null,"unavailable");}
        });
    }
    private void showAd(String id) {
        if(!adEligible() || ad==null){send(id,"unavailable");startAdsIfAllowed();return;}
        InterstitialAd ready=ad;ad=null;
        ready.setFullScreenContentCallback(new FullScreenContentCallback(){
            @Override public void onAdDismissedFullScreenContent(){send(id,"closed");startAdsIfAllowed();}
            @Override public void onAdFailedToShowFullScreenContent(AdError e){send(id,"unavailable");startAdsIfAllowed();}
        });
        ready.show(host);
    }
    private void send(String id,String outcome){
        if(closed)return;
        JSONObject r=new JSONObject();
        try {r.put("v",1);if(id!=null)r.put("id",id);r.put("configured",billingEnabled||adsEnabled);r.put("status",status);
            ProductDetails.OneTimePurchaseOfferDetails offer=offer();
            r.put("price",offer==null?"":offer.getFormattedPrice());r.put("adReady",ad!=null&&adEligible());
            r.put("privacyRequired",privacyRequired());r.put("outcome",outcome);host.deliver(r);
        }catch(JSONException ignored){}
    }
    void close(){closed=true;lifecycle++;ad=null;waiting.clear();if(billing!=null)billing.endConnection();}
}
