import XCTest
@testable import TasksApp

final class TaskStoreTests: XCTestCase {
    private var suiteName: String!
    private var defaults: UserDefaults!

    override func setUp() {
        super.setUp()
        suiteName = "com.factory.TasksAppTests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suiteName)!
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suiteName)
        defaults = nil
        suiteName = nil
        super.tearDown()
    }

    func testAddTaskPersistsAcrossReload() {
        let store = TaskStore(defaults: defaults)
        XCTAssertTrue(store.addTask(title: "Write unit tests"))
        XCTAssertEqual(store.tasks.count, 1)

        let reloaded = TaskStore(defaults: defaults)
        XCTAssertEqual(reloaded.tasks.map(\.title), ["Write unit tests"])
    }

    func testBlankTitleSetsErrorAndDoesNotAddTask() {
        let store = TaskStore(defaults: defaults)
        XCTAssertFalse(store.addTask(title: "   "))
        XCTAssertEqual(store.tasks.count, 0)
        XCTAssertNotNil(store.errorMessage)
    }
}
