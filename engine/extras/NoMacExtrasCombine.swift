@_exported import Combine
import Foundation
extension Result {
    public var publisher: AnyPublisher<Success, Failure> {
        switch self {
        case .success(let v): return Just(v).setFailureType(to: Failure.self).eraseToAnyPublisher()
        case .failure(let e): return Fail(error: e).eraseToAnyPublisher()
        }
    }
}

extension OperationQueue: @retroactive Scheduler {
    public struct SchedulerTimeType: Strideable, Codable, Hashable, Sendable {
        public var date: Date
        public init(_ date: Date) { self.date = date }
        public func distance(to other: SchedulerTimeType) -> Stride { Stride(other.date.timeIntervalSince(date)) }
        public func advanced(by n: Stride) -> SchedulerTimeType { SchedulerTimeType(date.addingTimeInterval(n.timeInterval)) }
        public struct Stride: ExpressibleByFloatLiteral, Comparable, SignedNumeric, Codable, SchedulerTimeIntervalConvertible, Sendable {
            public var timeInterval: TimeInterval
            public var magnitude: TimeInterval { get { timeInterval } set { timeInterval = newValue } }
            public init(_ t: TimeInterval) { timeInterval = t }
            public init(floatLiteral t: TimeInterval) { timeInterval = t }
            public init(integerLiteral t: TimeInterval) { timeInterval = t }
            public init?<T: BinaryInteger>(exactly n: T) { guard let v = TimeInterval(exactly: n) else { return nil }; timeInterval = v }
            public static func < (a: Stride, b: Stride) -> Bool { a.timeInterval < b.timeInterval }
            public static func * (a: Stride, b: Stride) -> Stride { Stride(a.timeInterval * b.timeInterval) }
            public static func + (a: Stride, b: Stride) -> Stride { Stride(a.timeInterval + b.timeInterval) }
            public static func - (a: Stride, b: Stride) -> Stride { Stride(a.timeInterval - b.timeInterval) }
            public static func *= (a: inout Stride, b: Stride) { a = a * b }
            public static func += (a: inout Stride, b: Stride) { a = a + b }
            public static func -= (a: inout Stride, b: Stride) { a = a - b }
            public static func seconds(_ s: Int) -> Stride { Stride(Double(s)) }
            public static func seconds(_ s: Double) -> Stride { Stride(s) }
            public static func milliseconds(_ n: Int) -> Stride { Stride(Double(n) / 1e3) }
            public static func microseconds(_ n: Int) -> Stride { Stride(Double(n) / 1e6) }
            public static func nanoseconds(_ n: Int) -> Stride { Stride(Double(n) / 1e9) }
        }
    }
    public struct SchedulerOptions: Sendable { public init() {} }
    public var now: SchedulerTimeType { SchedulerTimeType(Date()) }
    public var minimumTolerance: SchedulerTimeType.Stride { .init(0) }
    public func schedule(options: SchedulerOptions?, _ action: @escaping () -> Void) {
        nonisolated(unsafe) let faz = action
        addOperation { faz() }
    }
    public func schedule(after date: SchedulerTimeType, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?, _ action: @escaping () -> Void) {
        nonisolated(unsafe) let faz = action
        DispatchQueue.global().asyncAfter(deadline: .now() + max(0, date.date.timeIntervalSinceNow)) { self.addOperation { faz() } }
    }
    public func schedule(after date: SchedulerTimeType, interval: SchedulerTimeType.Stride, tolerance: SchedulerTimeType.Stride, options: SchedulerOptions?, _ action: @escaping () -> Void) -> any Cancellable {
        nonisolated(unsafe) let faz = action
        let t = DispatchSource.makeTimerSource(queue: .global())
        t.schedule(deadline: .now() + max(0, date.date.timeIntervalSinceNow), repeating: interval.timeInterval)
        t.setEventHandler { self.addOperation { faz() } }
        t.resume()
        return AnyCancellable { t.cancel() }
    }
}
