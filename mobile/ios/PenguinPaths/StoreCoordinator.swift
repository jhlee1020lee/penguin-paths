import Foundation
import StoreKit

@MainActor
final class StoreCoordinator {
    enum Status: String { case unknown, free, owned, pending }
    private(set) var status: Status = .unknown
    private(set) var price = ""
    var changed: (() -> Void)?
    private let identifier = (Bundle.main.object(forInfoDictionaryKey: "PuhingRemovalProduct") as? String ?? "")
        .trimmingCharacters(in: .whitespacesAndNewlines)
    var isConfigured: Bool { !identifier.isEmpty }
    private var product: Product?
    private var updates: Task<Void, Never>?
    private var refreshing: Task<Void, Never>?
    private var purchasing = false
    private var syncing = false
    private var lastRefresh = Date.distantPast
    private var entitlementsGeneration = 0
    private var pendingKey: String { "puhing.pending." + identifier }

    func start() {
        guard isConfigured, updates == nil else { return }
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard let self, !Task.isCancelled else { return }
                await self.handle(result)
            }
        }
        Task { [weak self] in
            for await result in Transaction.unfinished {
                guard let self else { return }
                await self.handle(result)
            }
        }
        refreshAfterActivation()
    }

    func refreshAfterActivation() {
        guard isConfigured, refreshing == nil, !purchasing, !syncing,
              Date().timeIntervalSince(lastRefresh) > 4 else { return }
        lastRefresh = Date()
        refreshing = Task { [weak self] in
            guard let self else { return }
            await self.refreshEntitlements()
            await self.fetchProduct()
            self.refreshing = nil
        }
    }

    private func fetchProduct() async {
        do {
            let items = try await Product.products(for: [identifier])
            product = items.first { $0.id == identifier && $0.type == .nonConsumable }
        } catch { product = nil }
        price = product?.displayPrice ?? ""
        changed?()
    }

    private func refreshEntitlements() async {
        entitlementsGeneration += 1
        let revision = entitlementsGeneration
        var owns = false, invalid = false
        for await result in Transaction.currentEntitlements {
            guard result.unsafePayloadValue.productID == identifier else { continue }
            switch result {
            case .verified(let item):
                if item.productType == .nonConsumable && item.revocationDate == nil { owns = true }
            case .unverified: invalid = true
            }
        }
        guard revision == entitlementsGeneration else { return }
        if owns { UserDefaults.standard.removeObject(forKey: pendingKey) }
        status = owns ? .owned : invalid ? .unknown : UserDefaults.standard.bool(forKey: pendingKey) ? .pending : .free
        changed?()
    }

    private func handle(_ result: VerificationResult<Transaction>) async {
        // Looking at an unverified product ID only filters events. Entitlement changes require verification.
        guard result.unsafePayloadValue.productID == identifier else { return }
        switch result {
        case .verified(let t):
            guard t.productType == .nonConsumable else { return }
            entitlementsGeneration += 1
            UserDefaults.standard.removeObject(forKey: pendingKey)
            status = t.revocationDate == nil ? .owned : .free
            changed?()
            await t.finish()
        case .unverified:
            await refreshEntitlements()
        }
    }

    func purchase() async -> String {
        guard isConfigured, !purchasing, !syncing, let product else { return "unavailable" }
        if status == .owned { return "ok" }
        guard status == .free else { return "unavailable" }
        purchasing = true
        defer { purchasing = false }
        do {
            switch try await product.purchase() {
            case .success(let result):
                guard case .verified(let transaction) = result, transaction.productID == identifier,
                      transaction.productType == .nonConsumable, transaction.revocationDate == nil else {
                    await refreshEntitlements()
                    return "unavailable"
                }
                await handle(result)
                return "ok"
            case .pending:
                // An approval delivered by Transaction.updates may already have arrived during the await.
                if status != .owned {
                    entitlementsGeneration += 1
                    UserDefaults.standard.set(true, forKey: pendingKey)
                    status = .pending
                    changed?()
                }
                return "ok"
            case .userCancelled: return "cancelled"
            @unknown default: return "unavailable"
            }
        } catch { return "unavailable" }
    }

    func restore() async -> String {
        guard isConfigured, !purchasing, !syncing else { return "unavailable" }
        syncing = true
        defer { syncing = false }
        do {
            try await AppStore.sync()
            await refreshEntitlements()
            if product == nil { await fetchProduct() }
            return status == .unknown ? "unavailable" : "ok"
        } catch let error as StoreKitError {
            if case .userCancelled = error { return "cancelled" }
            return "unavailable"
        } catch { return "unavailable" }
    }

    deinit { updates?.cancel(); refreshing?.cancel() }
}
