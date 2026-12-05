/* Leave-now logic for Sanj's Planner. Pure functions: no DOM, no network, no clock reads.
 * Loaded by index.html with a plain <script> tag (no build step). Also loadable from
 * Node so tests/leave-now.test.js can run it with `node --test`.
 *
 * Time model: "minutes from now". The caller passes the Boston wall-clock minute of day
 * (fractional is fine) and unix seconds for "now"; bus times are unix seconds, so a bus is
 * (t - nowSec) / 60 minutes away and a class is (startMin - nowMin) minutes away. Nothing
 * here converts time zones.
 */
(function(root, factory){
  if(typeof module === 'object' && module.exports) module.exports = factory();
  else root.LeaveNow = factory();
})(typeof self !== 'undefined' ? self : this, function(){

  // PLACEHOLDERS: not measured. Replace walk/ride/buffer with Sanj's real numbers.
  var CONFIG = {
    categories: ['college', 'other'],   // classes and work shifts (design decision D1)
    walkToStopMin: 5,
    rideMin: 14,
    walkToClassMin: 5,
    bufferMin: 0,
    tightMin: 2,                        // "Leave now" at or under this many minutes (D4)
    staleOkMs: 3 * 60 * 1000            // keep the last good list this long if a refresh fails
  };

  function toMinutes(t){
    var parts = String(t).split(':');
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  // Next event today that STARTS after now, in the allowed categories, earliest first.
  // (Unlike the Up Next list, an event already under way is not a candidate.)
  function pickNextEvent(events, dayIndex, nowMin, categories){
    var best = null;
    (events || []).forEach(function(ev){
      if(!ev || ev.day !== dayIndex) return;
      if(categories.indexOf(ev.category) === -1) return;
      var start = toMinutes(ev.start);
      if(!(start > nowMin)) return;
      if(best === null || start < best.startMin) best = { event: ev, startMin: start };
    });
    return best;
  }

  // First qualifying event on a later day (wraps the week); null if there is none.
  function pickNextEventLater(events, dayIndex, categories){
    for(var step = 1; step <= 7; step++){
      var day = (dayIndex + step) % 7;
      var best = null;
      (events || []).forEach(function(ev){
        if(!ev || ev.day !== day) return;
        if(categories.indexOf(ev.category) === -1) return;
        var start = toMinutes(ev.start);
        if(best === null || start < best.startMin) best = { event: ev, startMin: start, day: day };
      });
      if(best) return best;
    }
    return null;
  }

  // data: undefined = never fetched, null = fetch failed, [] = none left, [items] = departures.
  // item: { arrival_time, departure_time?, is_real_time?, is_cancelled? } with unix seconds.
  function departureSec(item){
    return typeof item.departure_time === 'number' ? item.departure_time : item.arrival_time;
  }

  function compute(input){
    var cfg = input.config || CONFIG;
    var data = input.departures;
    if(data === undefined) return { state: 'loading' };
    if(data === null) return { state: 'unavailable' };

    var picked = pickNextEvent(input.events, input.dayIndex, input.nowMin, cfg.categories);
    if(!picked) return { state: 'no-event', later: pickNextEventLater(input.events, input.dayIndex, cfg.categories) };

    var classIn = picked.startMin - input.nowMin;
    var tail = cfg.rideMin + cfg.walkToClassMin;

    var buses = data
      .filter(function(item){ return item && !item.is_cancelled && typeof departureSec(item) === 'number'; })
      .map(function(item){
        var boardIn = (departureSec(item) - input.nowSec) / 60;
        return {
          item: item,
          depSec: departureSec(item),
          boardIn: boardIn,
          leaveIn: boardIn - cfg.walkToStopMin - cfg.bufferMin,
          arriveIn: boardIn + tail,
          arriveSec: departureSec(item) + tail * 60
        };
      })
      .sort(function(a, b){ return a.boardIn - b.boardIn; })
      .filter(function(b){ return b.leaveIn >= 0; });   // gone: you can no longer reach the stop in time

    var result = { event: picked.event, startMin: picked.startMin, classIn: classIn };
    if(buses.length === 0){ result.state = 'none-left'; return result; }

    var chosenIdx = -1;
    for(var i = 0; i < buses.length; i++){
      if(buses[i].arriveIn <= classIn){ chosenIdx = i; break; }
    }

    if(chosenIdx === -1){
      var first = buses[0];
      result.state = 'late';
      result.bus = first;
      result.minutesLate = Math.ceil(first.arriveIn - classIn);
      return result;
    }

    var chosen = buses[chosenIdx];
    result.bus = chosen;
    result.next = buses[chosenIdx + 1] || null;
    result.nextLateBy = result.next ? Math.ceil(result.next.arriveIn - classIn) : 0;
    result.leaveInMin = Math.floor(chosen.leaveIn);
    result.inHandMin = Math.floor(classIn - chosen.arriveIn);
    result.spareMin = Math.floor(chosen.leaveIn);
    result.state = chosen.leaveIn <= cfg.tightMin ? 'tight' : 'catchable';
    if(result.next && result.nextLateBy <= 0) result.next = null;  // next bus also makes it: not worth drawing as "late"
    return result;
  }

  // After a refresh: keep the previous good list for a short while if the new fetch failed,
  // so one dropped request does not flip the card to "unavailable".
  function mergeFetch(prev, prevAtMs, fetched, nowMs, maxAgeMs){
    if(fetched !== null) return { data: fetched, at: nowMs };
    if(Array.isArray(prev) && prevAtMs && (nowMs - prevAtMs) < maxAgeMs) return { data: prev, at: prevAtMs };
    return { data: null, at: prevAtMs || 0 };
  }

  return {
    CONFIG: CONFIG,
    toMinutes: toMinutes,
    pickNextEvent: pickNextEvent,
    pickNextEventLater: pickNextEventLater,
    compute: compute,
    mergeFetch: mergeFetch
  };
});
