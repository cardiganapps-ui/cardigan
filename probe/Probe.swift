import SwiftUI
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {}

@objc(SceneDelegate)
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    let model = GlassTabModel()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let window = UIWindow(windowScene: scene as! UIWindowScene)
        let parent = UIViewController()
        window.rootViewController = parent
        self.window = window
        window.makeKeyAndVisible()
        // The "web" button, exactly where the sheet's footer button sits.
        let web = UIButton(type: .custom)
        web.accessibilityIdentifier = "WEB-BUTTON"
        web.backgroundColor = .systemTeal
        parent.view.addSubview(web)
        model.tabs = [GlassTab(id: "home", title: "Inicio", symbol: "house"), GlassTab(id: "agenda", title: "Agenda", symbol: "calendar")]
        guard #available(iOS 26.0, *) else { print("PROBE needs iOS 26"); return }
        // Same steps as NativeChromePlugin.mountIfNeeded().
        let hosting = UIHostingController(rootView: GlassTabBar(model: model))
        hosting.view.backgroundColor = .clear
        parent.addChild(hosting)
        parent.view.addSubview(hosting.view)
        hosting.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            hosting.view.leadingAnchor.constraint(equalTo: parent.view.leadingAnchor),
            hosting.view.trailingAnchor.constraint(equalTo: parent.view.trailingAnchor),
            hosting.view.bottomAnchor.constraint(equalTo: parent.view.safeAreaLayoutGuide.bottomAnchor, constant: -8),
            hosting.view.heightAnchor.constraint(equalToConstant: 56)
        ])
        hosting.didMove(toParent: parent)

        func report(_ label: String) {
            let h = window.bounds.height, w = window.bounds.width
            web.frame = CGRect(x: 16, y: h - 105, width: w - 32, height: 39)
            var out: [String] = []
            for fromBottom in stride(from: 104.0, through: 67.0, by: -6.0) {
                let v = window.hitTest(CGPoint(x: w / 2, y: h - fromBottom), with: nil)
                out.append("\(Int(fromBottom)):\(v === web ? "button" : (v.map { String(describing: type(of: $0)).prefix(28).description } ?? "nil"))")
            }
            print("PROBE \(label) | bar \(hosting.view.frame) screen \(window.bounds.size) | \(out.joined(separator: " "))")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            print("PROBE iOS \(UIDevice.current.systemVersion)")
            report("bar visible")
            self.model.visible = false
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                report("bar hidden, as today")
                hosting.view.isUserInteractionEnabled = false
                report("bar hidden, with fix")
                self.model.visible = true
                hosting.view.isUserInteractionEnabled = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                    report("bar visible again")
                    print("PROBE done"); fflush(stdout); exit(0)
                }
            }
        }
    }
}
