package it.seul2027.app;
import org.junit.Test;
import static org.junit.Assert.*;
public class CountdownWindowTest {
    @Test public void lowerTimerNeverContainsTotalHours() {
        assertEquals(13*3600000L+12000,CountdownWindow.remainder(89*CountdownWindow.DAY+13*3600000L+12000));
    }
    @Test public void dailyResetIsScheduledJustAfterDayDecrements() {
        long now=1000,target=now+3*CountdownWindow.DAY;
        assertEquals(now+1,CountdownWindow.nextBoundary(now,target));
        assertEquals(CountdownWindow.DAY-1,CountdownWindow.remainder(target-(now+1)));
        assertEquals(now+CountdownWindow.DAY+1,CountdownWindow.nextBoundary(now+1,target));
    }
    @Test public void endedCountdownSchedulesNothing() {
        assertEquals(-1,CountdownWindow.nextBoundary(1000,1000));
        assertEquals(0,CountdownWindow.remainder(-1));
    }
}
