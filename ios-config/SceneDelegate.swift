//  SceneDelegate.swift
//  Cardigan — owns the app window and everything iOS delivers per scene.
//
//  Apps built with the iOS 27 SDK (Xcode 27) must use the UIScene life
//  cycle: an app without a scene manifest crashes at launch on iOS 27, and
//  UIKit stops calling the matching AppDelegate methods. This file replaces
//  the one from Capacitor's template (same name, already registered in its
//  Xcode project) and adds the three things Cardigan needs on top:
//    1. The root view controller is CardiganBridgeViewController, which
//       feeds the widgets. Capacitor's own class would leave them empty.
//    2. Home Screen quick actions. They now arrive here, not in AppDelegate.
//    3. Clearing the icon badge when the app becomes active.
//
//  Copied over the template's file by scripts/apply-ios-config.sh, which
//  also removes the storyboard entries from Info.plist so the window is
//  created once, here.

import Capacitor
import UIKit
import UserNotifications

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = CardiganBridgeViewController()
        self.window = window
        window.makeKeyAndVisible()

        // Links and universal links that launched the app.
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // A quick action that launched the app.
        if let shortcutItem = connectionOptions.shortcutItem {
            openWhenReady(shortcutItem)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        // A delivered push can leave a number on the icon, and there is no
        // in-app notification centre to clear it.
        if #available(iOS 16.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(0)
        } else {
            UIApplication.shared.applicationIconBadgeNumber = 0
        }
    }

    // MARK: - Home Screen quick actions

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(route(shortcutItem))
    }

    // Each item carries its cardigan.mx URL in UserInfo. Sending it through
    // Capacitor's open-url path fires appUrlOpen, which nativeDeepLinks.ts
    // already routes (the same way Android's shortcuts work).
    @discardableResult
    private func route(_ shortcutItem: UIApplicationShortcutItem) -> Bool {
        guard let raw = shortcutItem.userInfo?["url"] as? String, let url = URL(string: raw) else {
            return false
        }
        return ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    // On a cold start the plugins are not listening yet, so wait for the web
    // view to appear once. SceneDelegateProxy does the same for links.
    private func openWhenReady(_ shortcutItem: UIApplicationShortcutItem) {
        var token: NSObjectProtocol?
        token = NotificationCenter.default.addObserver(forName: .capacitorViewDidAppear, object: nil, queue: .main) { [weak self] _ in
            if let token {
                NotificationCenter.default.removeObserver(token)
            }
            self?.route(shortcutItem)
        }
    }
}
