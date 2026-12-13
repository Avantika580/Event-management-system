import test from "node:test";
import assert from "node:assert/strict";
import {utcStart, istInput, clock, venueText} from "../src/screenings.mjs";
test("IST schedule boundaries are inclusive, independent of browser timezone",()=>{
  for(const [time,expected] of [["07:59",null],["08:00","02:30"],["12:00","06:30"],["18:59","13:29"],["19:00","13:30"],["19:01",null],["20:00",null],["08:65",null],["",null]]){
    const result=utcStart("2035-01-01",time);
    assert.equal(result,expected?"2035-01-01T"+expected+":00.000Z":null);
    if(result) assert.equal(istInput(result),"2035-01-01T"+time);
  }
  assert.equal(utcStart("2035-02-30","09:00"),null);
});
test("noon and midnight rollovers",()=>{
 assert.equal(clock("2035-01-01T06:30Z"),"12:00 PM");
 assert.equal(clock("2035-01-01T18:30Z"),"12:00 AM");
 assert.equal(istInput("2035-01-01T18:30Z"),"2035-01-02T00:00");
});
test("only a repeated trailing city is removed",()=>{
 assert.equal(venueText("Metro INOX, Marine lines Mumbai, Mumbai"),"Metro INOX, Marine lines, Mumbai");
 assert.equal(venueText("PVR, Pune"),"PVR, Pune");
 assert.equal(venueText("PVR, Mumbai Road, Mumbai"),"PVR, Mumbai Road, Mumbai");
});
