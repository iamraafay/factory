import XCTest

final class HoldoutUITests: XCTestCase {
    private var targetBundleId: String {
        ProcessInfo.processInfo.environment["HOLDOUT_TARGET_BUNDLE_ID"] ?? "com.factory.TasksApp"
    }

    func testDemoSmokeLaunch() {
        let app = XCUIApplication(bundleIdentifier: targetBundleId)
        app.launch()
        XCTAssertTrue(app.textFields["task-title-input"].waitForExistence(timeout: 10))
    }
}
