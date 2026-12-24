-- pocket8 test cart
-- by pocket8
-- checks picture, buttons, sound,
-- touch and saving on this device

pages={"buttons","picture","sound","touch","saving"}
page=1 t0=0 frames=0 fps_=0 last=0
trail={}

function _init()
 cartdata("pocket8_test")
 dset(0,dget(0)+1)
 poke(0x5f2d,1)
 -- sfx 0: a short scale, sfx 1: a beat, written by hand
 for i=0,31 do
  local n=({24,26,28,29,31,33,35,36})[i%8+1]
  poke2(0x3200+i*2,n|(3<<6)|((i<8 and 5 or 0)<<9))
  poke2(0x3244+i*2,(i%4==0 and 12 or 24)|(6<<6)|((i%2==0 and 4 or 0)<<9))
 end
 poke(0x3200+65,8) poke(0x3244+65,12)
end

function _update60()
 frames+=1
 if t()-last>=1 then fps_=frames frames=0 last=t() end
 -- o and x together turn the page, so all buttons can be tested
 local both=btn(4) and btn(5)
 if both and not held then page=page%#pages+1 end
 held=both
 if page==3 then
  if btnp(2) then sfx(0) end
  if btnp(3) then sfx(1) end
 end
 if page==4 then
  add(trail,{stat(32),stat(33),stat(34)})
  if #trail>40 then deli(trail,1) end
 end
end

function button(x,y,b,p,s)
 local on=btn(b,p)
 rectfill(x,y,x+8,y+8,on and 11 or 1)
 print(s,x+1,y+2,on and 0 or 6)
end

function _draw()
 cls(0)
 rectfill(0,0,127,8,13)
 print("pocket8 test",2,2,7)
 print(page.."/"..#pages.." "..pages[page],76,2,7)
 print("🅾️+❎ next page",32,120,5)
 if page==1 then
  for p=0,7 do
   local y=14+p*12
   print("p"..(p+1),4,y+2,6)
   for b,s in pairs({"⬅️","➡️","⬆️","⬇️","🅾️","❎"}) do button(12+b*16,y,b-1,p,s) end
  end
 elseif page==2 then
  for c=0,15 do rectfill(c*8,12,c*8+7,28,c) pal(c,c+128,0) end
  pal()
  -- one pixel lines show uneven scaling
  for x=0,127,2 do line(x,32,x,52,7) end
  for y=32,52,2 do line(64,y,127,y,8) end
  local x=(t()*60)%128
  rectfill(x,60,x+7,67,10)
  rectfill(127-x,70,134-x,77,12)
  rect(0,82,127,112,7)
  print("frames per second "..fps_,20,90,fps_>=58 and 11 or 8)
  print("clock "..stat(93)..":"..stat(94)..":"..stat(95),20,100,6)
 elseif page==3 then
  print("⬆️ scale",40,40,7)
  print("⬇️ beat",40,50,7)
  for i=0,3 do
   local n=stat(46+i)
   print("channel "..i..": "..(n>=0 and "sfx "..n or "-"),32,70+i*8,n>=0 and 11 or 5)
  end
 elseif page==4 then
  print("touch the screen",32,40,6)
  for i,p in pairs(trail) do circfill(p[1],p[2],p[3]>0 and 4 or 1,p[3]>0 and 8+i%8 or 5) end
  print(stat(32)..","..stat(33).." button "..stat(34),32,112,6)
 else
  print("this cart was started",22,44,6)
  print(dget(0),58,56,11)
  print(dget(0)==1 and "time" or "times",54,66,6)
  print("reset it: this should go up",10,84,5)
  print("",0,0)
 end
end
