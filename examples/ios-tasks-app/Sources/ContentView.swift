import SwiftUI

struct ContentView: View {
    @StateObject private var store = TaskStore()
    @State private var newTitle = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                HStack(spacing: 8) {
                    TextField("New task title", text: $newTitle)
                        .textFieldStyle(.roundedBorder)
                        .accessibilityIdentifier("task-title-input")

                    Button("Add Task") {
                        if store.addTask(title: newTitle) {
                            newTitle = ""
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("add-task-button")
                }
                .padding(.horizontal)

                if let error = store.errorMessage {
                    Text(error)
                        .foregroundStyle(.red)
                        .font(.footnote)
                        .accessibilityIdentifier("task-error-banner")
                }

                List(store.tasks) { task in
                    Text(task.title)
                }
                .accessibilityIdentifier("task-list")
            }
            .padding(.top)
            .navigationTitle("Tasks")
        }
    }
}
