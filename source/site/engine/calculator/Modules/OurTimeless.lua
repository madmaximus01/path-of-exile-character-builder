-- What Undying Hate and Heroic Tragedy turn a Notable into, by the jewel's own number (2 Jan 2027; copied to Modules/OurTimeless.lua by
-- tools/eng_patch.py). the calculator looks it up in 15 MB of packed tables, which our calculator cannot unpack and the app need not carry:
-- Modules/TimelessJewel.lua is the game's own roll those tables were made with, so it is rolled here for the one Notable that is asked.
-- Checked against the whole of both tables (tools/test_timeless.py): every jewel number, socket and Notable the same.
local roll = LoadModule("Modules/TimelessJewel")
local never = { abyss_notable_22 = true }      -- (the one Notable with no weight: in neither table)
-- how likely each is: 100 (Undying Hate), 500 (Heroic Tragedy) but for these (read from how often each stands in the whole table, then proven by it: the roll only fits with these)
local usual = { abyss = 100, kalguur = 500 }
local weight = { kalguur_notable1 = 1000, kalguur_notable2 = 1000, kalguur_notable4 = 1000, kalguur_notable14 = 1000, kalguur_notable15 = 1000, kalguur_notable27 = 1000,
	kalguur_notable35 = 1000, kalguur_notable3 = 250, kalguur_notable13 = 250, kalguur_notable33 = 250 }
local pools, breaks = { }, { }
local function pool(tree, kind)
	if not pools[kind] then
		local out = { }
		for _, n in ipairs(tree.legion.nodes) do
			local num = tostring(n.id):match("^" .. kind .. "_notable_?(%d+)$")
			if num and not never[n.id] then out[#out + 1] = { id = n.id, weight = weight[n.id] or usual[kind], num = tonumber(num) } end
		end
		table.sort(out, function(a, b) return a.num < b.num end)
		pools[kind] = out
	end
	return pools[kind]
end
-- Is the jewel's own number known? A guide that only names the jewel gives none: its text says "(100-8000) songworthy deeds" (the calculator would take the
-- middle, 4050, which is nobody's jewel) or names no conqueror (0: tools/eng_patch.py)
function ourJewelNumber(spec, conqueredBy, socketId)
	if conqueredBy.conqueror.id == 0 then return false end
	local item = spec.build and spec.build.itemsTab.items[spec.jewels[socketId] or 0]
	for _, l in ipairs(item and item.explicitModLines or { }) do
		if l.line:find("songworthy deeds") or l.line:find("souls in tribute") then return not l.line:find("%(%d+%-%d+%)") or (l.range or 0.5) ~= 0.5 end
	end
	return true
end
-- nil = not known: then it is asked instead (passives.lua)
return function(spec, conqueredBy, socketId, nodeId, version)
	local tree = spec.tree
	local kind, seed, slot = conqueredBy.conqueror.type, conqueredBy.id, tree.jewelSlotIndex[socketId]
	if not ourJewelNumber(spec, conqueredBy, socketId) or not slot or seed ~= math.floor(seed) or seed < data.timelessJewelSeedMin[version] or seed > data.timelessJewelSeedMax[version] then return end
	local key = version .. ":" .. seed .. ":" .. slot
	breaks[key] = breaks[key] or roll.BreakValue(seed, version, slot)
	local got = roll.ConquerNotable(nodeId, breaks[key], pool(tree, kind))
	return got and got.id
end
