package it.seul2027.app;
final class CountdownWindow {
    static final long DAY = 86400000L;
    static long remainder(long remaining) { return Math.max(0,remaining)%DAY; }
    static long nextBoundary(long now,long target) {
        return target<=now ? -1 : now+remainder(target-now)+1;
    }
}
