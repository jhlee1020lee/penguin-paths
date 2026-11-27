import UIKit
import WebKit
import XCTest
@testable import PenguinPaths

@MainActor
final class GameHostTests: XCTestCase {
    func testLocalOriginStorageAndNativeStatusAcrossReload() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let root = try XCTUnwrap(scene.windows.first { $0.rootViewController is GameViewController }?.rootViewController)
        let game = try XCTUnwrap(root.view.subviews.compactMap { $0 as? WKWebView }.first)
        let check = "typeof globalThis.PuhingStoreReply === 'function' && !!document.querySelector('#board')"
        try await waitForWeb(game, check)
        let origin = try await game.evaluateJavaScript("location.protocol + '//' + location.host") as? String
        XCTAssertEqual(origin, "penguinpaths://localhost")
        let value = try await game.evaluateJavaScript("localStorage.setItem('ios-host-test', 'persisted'); globalThis.PENGUIN_STAGE_TEST === true") as? Bool
        XCTAssertEqual(value, true)
        let native = try await game.callAsyncJavaScript("""
            const original = globalThis.PuhingStoreReply;
            return await new Promise(resolve => {
                const stop = setTimeout(() => { globalThis.PuhingStoreReply=original; resolve('timeout'); }, 5000);
                globalThis.PuhingStoreReply = event => {
                    original(event);
                    if (event.id === 'ios-host-check') {
                        clearTimeout(stop); globalThis.PuhingStoreReply=original;
                        resolve(event.v===1 && typeof event.configured==='boolean' ? 'ok' : 'invalid');
                    }
                };
                window.webkit.messageHandlers.puhingStore.postMessage({v:1,id:'ios-host-check',action:'status'});
            });
            """, arguments: [:], in: nil, contentWorld: .page) as? String
        XCTAssertEqual(native, "ok")

        _ = try await game.evaluateJavaScript("window.__iosHostOldPage=true")
        game.reload()
        try await waitForWeb(game, "window.__iosHostOldPage !== true && (" + check + ")")
        let stored = try await game.evaluateJavaScript("const t = localStorage.getItem('ios-host-test'); localStorage.removeItem('ios-host-test'); t") as? String
        XCTAssertEqual(stored, "persisted")
    }

    private func waitForWeb(_ game: WKWebView, _ predicate: String) async throws {
        let until = Date().addingTimeInterval(25)
        while Date() < until {
            if (try? await game.evaluateJavaScript(predicate) as? Bool) == true { return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("The bundled game did not reach the expected page state.")
    }
}
