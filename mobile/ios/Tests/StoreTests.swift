import XCTest
import StoreKitTest
@testable import PenguinPaths

@MainActor
final class StoreTests: XCTestCase {
    private func waitFor(_ condition: @escaping () -> Bool) async throws {
        let limit = Date().addingTimeInterval(20)
        while !condition() && Date() < limit { try await Task.sleep(nanoseconds: 100_000_000) }
        XCTAssertTrue(condition(), "StoreKit did not reach the expected state in 20 seconds.")
    }

    func testVerifiedPurchaseAndRestore() async throws {
        let session = try SKTestSession(configurationFileNamed: "LocalProducts")
        session.resetToDefaultState()
        UserDefaults.standard.removeObject(forKey: "puhing.pending.test.penguinpaths.removeads")
        session.clearTransactions()
        session.disableDialogs = true
        defer { session.clearTransactions(); session.resetToDefaultState() }

        let store = StoreCoordinator()
        store.start()
        try await waitFor { store.status == .free && !store.price.isEmpty }
        let outcome = await store.purchase()
        XCTAssertEqual(outcome, "ok")
        XCTAssertEqual(store.status, .owned)

        let reopened = StoreCoordinator()
        reopened.start()
        try await waitFor { reopened.status == .owned }
        let restored = await reopened.restore()
        XCTAssertEqual(restored, "ok")
        XCTAssertEqual(reopened.status, .owned)
    }

    func testAskToBuyGrantsOwnershipAfterApproval() async throws {
        let session = try SKTestSession(configurationFileNamed: "LocalProducts")
        session.resetToDefaultState()
        UserDefaults.standard.removeObject(forKey: "puhing.pending.test.penguinpaths.removeads")
        session.clearTransactions()
        session.disableDialogs = true
        session.askToBuyEnabled = true
        defer { session.clearTransactions(); session.resetToDefaultState() }

        let store = StoreCoordinator()
        store.start()
        try await waitFor { store.status == .free && !store.price.isEmpty }
        let result = await store.purchase()
        XCTAssertEqual(result, "ok")
        XCTAssertEqual(store.status, .pending)
        let pendingRestore = await store.restore()
        XCTAssertEqual(pendingRestore, "ok")
        XCTAssertEqual(store.status, .pending)
        let requested = try XCTUnwrap(session.allTransactions().last)
        try session.approveAskToBuyTransaction(identifier: requested.identifier)
        try await waitFor { store.status == .owned }
    }
}
