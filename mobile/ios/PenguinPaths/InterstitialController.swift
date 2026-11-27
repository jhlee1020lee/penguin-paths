import UIKit

#if canImport(GoogleMobileAds) && canImport(UserMessagingPlatform)
@preconcurrency import GoogleMobileAds
@preconcurrency import UserMessagingPlatform

@MainActor
final class InterstitialController: NSObject, FullScreenContentDelegate {
    var changed: (() -> Void)?
    private weak var host: UIViewController?
    private let unit = Bundle.main.object(forInfoDictionaryKey: "PuhingInterstitialUnit") as? String ?? ""
    private let appID = Bundle.main.object(forInfoDictionaryKey: "GADApplicationIdentifier") as? String ?? ""
    private var allowed = false
    private var generation = 0
    private var consenting = false
    private var consentChecked = false
    private var sdkStarted = false
    private var loading = false
    private var privacyOpen = false
    private var cached: InterstitialAd?
    private var loadedAt = Date.distantPast
    private var retryAfter = Date.distantPast
    private var timer: Task<Void, Never>?
    private var presenting: InterstitialAd?
    private var completion: CheckedContinuation<String, Never>?
    var isConfigured: Bool {
        (Bundle.main.object(forInfoDictionaryKey: "PuhingAdsEnabled") as? String) == "YES" && !unit.isEmpty && !appID.isEmpty
    }
    var privacyRequired: Bool {
        isConfigured && ConsentInformation.shared.privacyOptionsRequirementStatus == .required
    }
    var ready: Bool {
        allowed && isConfigured && ConsentInformation.shared.canRequestAds && cached != nil &&
            Date().timeIntervalSince(loadedAt) < 3300 && !privacyOpen && presenting == nil
    }

    func update(allowed newValue: Bool, presenter: UIViewController) {
        host = presenter
        guard newValue && isConfigured else {
            if allowed {
                generation += 1
                cached = nil
                timer?.cancel()
                timer = nil
            }
            allowed = false
            return
        }
        allowed = true
        prepare()
    }

    private func prepare() {
        guard allowed, isConfigured, UIApplication.shared.applicationState == .active,
              let host, host.viewIfLoaded?.window != nil, host.presentedViewController == nil,
              !consenting, !loading, !privacyOpen, presenting == nil, Date() >= retryAfter else { return }
        if !consentChecked {
            consenting = true
            let revision = generation
            ConsentInformation.shared.requestConsentInfoUpdate(with: RequestParameters()) { [weak self, weak host] error in
                guard let self else { return }
                guard revision == self.generation, self.allowed, let host else {
                    self.consenting = false; self.prepare(); return
                }
                guard error == nil, UIApplication.shared.applicationState == .active,
                      host.viewIfLoaded?.window != nil, host.presentedViewController == nil else {
                    self.consenting = false; self.retry(in: 60); return
                }
                ConsentForm.loadAndPresentIfRequired(from: host) { [weak self] formError in
                    guard let self else { return }
                    self.consenting = false
                    guard revision == self.generation, self.allowed else { self.prepare(); return }
                    self.consentChecked = formError == nil
                    self.changed?()
                    if self.consentChecked { self.prepare() } else { self.retry(in: 60) }
                }
            }
            return
        }
        guard ConsentInformation.shared.canRequestAds else { return }
        if !sdkStarted {
            sdkStarted = true
            MobileAds.shared.start()
        }
        if cached != nil && Date().timeIntervalSince(loadedAt) < 3300 { return }
        cached = nil
        loading = true
        let revision = generation
        Task { [weak self] in
            guard let self else { return }
            do {
                let result = try await InterstitialAd.load(with: unit, request: Request())
                loading = false
                guard revision == generation, allowed, ConsentInformation.shared.canRequestAds else { prepare(); return }
                result.fullScreenContentDelegate = self
                cached = result
                loadedAt = Date()
                changed?()
                retry(in: 3300)
            } catch {
                loading = false
                guard revision == generation && allowed else { prepare(); return }
                changed?()
                retry(in: 60)
            }
        }
    }

    private func retry(in seconds: Int) {
        timer?.cancel()
        guard allowed else { return }
        // Cache-expiry is a wake-up, not a cooldown on the next post-dismissal load.
        retryAfter = seconds >= 3300 ? .distantPast : Date().addingTimeInterval(Double(seconds))
        timer = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(seconds) * 1_000_000_000)
            guard !Task.isCancelled, let self else { return }
            self.prepare()
        }
    }

    func present(from host: UIViewController) async -> String {
        guard ready, let ad = cached, UIApplication.shared.applicationState == .active,
              host.viewIfLoaded?.window != nil, host.presentedViewController == nil else {
            prepare()
            return "unavailable"
        }
        cached = nil
        timer?.cancel()
        presenting = ad
        changed?()
        return await withCheckedContinuation { reply in
            completion = reply
            ad.present(from: host)
        }
    }

    func adDidDismissFullScreenContent(_ ad: FullScreenPresentingAd) { complete("closed") }
    func ad(_ ad: FullScreenPresentingAd, didFailToPresentFullScreenContentWithError error: Error) {
        complete("unavailable")
    }
    private func complete(_ result: String) {
        presenting = nil
        let reply = completion
        completion = nil
        reply?.resume(returning: result)
        changed?()
        prepare()
    }

    func privacy(from host: UIViewController) async -> String {
        guard privacyRequired, !privacyOpen, !consenting, presenting == nil,
              host.presentedViewController == nil, host.viewIfLoaded?.window != nil else { return "unavailable" }
        privacyOpen = true
        generation += 1
        cached = nil
        changed?()
        let outcome: String = await withCheckedContinuation { reply in
            ConsentForm.presentPrivacyOptionsForm(from: host) { error in
                reply.resume(returning: error == nil ? "ok" : "unavailable")
            }
        }
        privacyOpen = false
        changed?()
        prepare()
        return outcome
    }
}
#else
@MainActor
final class InterstitialController {
    var changed: (() -> Void)?
    var isConfigured: Bool { false }
    var ready: Bool { false }
    var privacyRequired: Bool { false }
    func update(allowed: Bool, presenter: UIViewController) {}
    func present(from host: UIViewController) async -> String { "unavailable" }
    func privacy(from host: UIViewController) async -> String { "unavailable" }
}
#endif
