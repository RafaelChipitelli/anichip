-- The controls of the video window, drawn to look like the rest of anichip in place of mpv's own:
-- the bar at the bottom, and at the top right "Next episode", "Skip opening" and "Skip ending".
-- mpv.mjs sends the times and which episode is next, and is told when the next one is wanted; it
-- then opens it in this same window.
local utils = require("mp.utils")
local LAST = 90 -- without the time of the ending: seconds from the end in which "Next episode" shows
local SKIP_SHOWN = 10 -- seconds "Skip opening" stays up by itself; after that, when the mouse moves
local TAIL = 10 -- an ending this close to the end of the video has nothing after it to skip to
local AWAY = 1 -- seconds without moving the mouse until the controls go away

-- Everything is measured on a screen 720 high. Colors are the ones of style.css, as BBGGRR.
local TEXT, DARK, FILL, FILL_3, MUTED = "F7F5F5", "0C0B0B", "2A2626", "3B3636", "CCC7C7"
local EDGE, PILL = 28, 42

-- Line icons in a 240 by 240 box. From Tabler Icons (https://tabler.io/icons), MIT License,
-- Copyright (c) 2020-2026 Paweł Kuna; play and pause are anichip's.
local ICONS = {
  play = "m 70 45 l 70 195 l 190 120",
  pause = "m 65 50 l 100 50 l 100 190 l 65 190 m 140 50 l 175 50 l 175 190 l 140 190",
  back = "m 63 130 b 65 131 67 132 68 134 b 69 136 70 138 70 140 l 70 200 b 70 203 69 205 67 207 b 65 209 63 210 60 210 b 57 210 55 209 53 207 b 51 205 50 203 50 200 l 50 140 b 50 137 52 134 54 132 b 57 130 59 130 63 130 m 108 130 b 115 131 120 134 124 139 b 128 143 130 149 130 155 l 130 185 b 130 190 129 194 126 198 b 124 202 121 205 117 207 b 113 209 109 210 104 210 b 97 210 92 207 87 202 b 83 198 80 192 80 185 l 80 155 b 80 150 81 145 84 141 b 87 137 90 134 95 132 b 99 130 104 130 108 130 m 104 150 b 102 151 100 153 100 156 l 100 185 b 100 186 101 187 101 188 b 102 189 103 190 105 190 b 107 190 108 189 109 188 b 109 187 110 186 110 185 l 110 156 b 110 154 109 152 108 151 b 107 150 106 150 104 150 m 64 50 l 150 50 b 160 50 170 52 179 57 b 188 61 196 67 203 74 b 209 82 214 90 217 101 b 220 109 220 118 220 127 b 218 138 215 149 209 158 b 204 165 198 171 191 176 b 184 181 177 185 169 187 b 165 189 162 189 160 189 b 157 189 155 188 153 186 b 151 185 151 183 150 181 b 150 179 150 176 151 174 b 152 172 154 171 156 170 b 156 170 158 169 161 169 l 163 168 b 166 167 169 166 172 165 b 177 162 182 159 186 154 b 193 147 197 139 199 130 b 200 122 200 115 198 107 b 196 100 192 93 187 87 b 182 81 176 76 168 73 b 163 71 157 70 150 70 l 64 70 l 77 83 b 78 84 79 86 80 87 b 80 90 80 93 79 95 b 77 97 75 99 73 100 b 70 100 67 100 65 99 l 63 97 l 33 67 b 31 65 30 63 30 60 b 30 57 31 55 33 53 l 63 23 l 65 21 b 67 20 70 20 73 20 b 75 21 77 23 79 25 b 80 27 80 30 80 33 b 79 34 78 36 77 37",
  forward = "m 123 130 b 125 131 127 132 128 134 b 129 136 130 138 130 140 l 130 200 b 130 203 129 205 127 207 b 125 209 123 210 120 210 b 117 210 115 209 113 207 b 111 205 110 203 110 200 l 110 140 b 110 137 112 134 114 132 b 117 130 119 130 123 130 m 168 130 b 175 131 180 134 184 139 b 188 143 190 149 190 155 l 190 185 b 190 190 189 194 186 198 b 184 202 181 205 177 207 b 173 209 169 210 164 210 b 157 210 152 207 147 202 b 143 198 140 192 140 185 l 140 155 b 140 150 141 145 144 141 b 147 137 150 134 155 132 b 159 130 164 130 168 130 m 164 150 b 162 151 160 153 160 156 l 160 185 b 160 186 161 187 161 188 b 162 189 163 190 165 190 b 167 190 168 189 169 188 b 169 187 170 186 170 185 l 170 156 b 170 154 169 152 168 151 b 167 150 166 150 164 150 m 176 70 l 90 70 b 83 70 77 71 72 73 b 64 76 58 81 53 87 b 48 93 44 99 42 107 b 40 114 39 122 41 130 b 43 139 47 147 53 154 b 58 159 63 162 68 165 b 71 166 74 167 77 168 l 79 169 b 82 170 84 170 85 171 b 87 172 89 174 90 176 b 90 178 90 180 90 181 b 89 184 88 186 85 188 b 84 189 81 189 79 189 b 77 189 75 188 72 188 l 71 187 b 63 185 55 181 48 176 b 42 171 36 165 31 158 b 25 148 21 138 20 126 b 20 117 20 108 23 100 b 26 90 31 81 37 74 b 44 66 52 61 61 57 b 70 52 80 50 90 50 l 176 50 l 163 37 b 162 36 161 34 160 33 b 160 30 160 27 161 25 b 163 23 165 21 167 20 b 170 20 173 20 175 21 l 177 23 l 207 53 b 209 55 210 57 210 60 b 210 63 209 65 207 67 l 177 97 l 175 99 b 173 100 170 100 167 100 b 165 99 163 97 161 95 b 160 93 160 90 160 87 b 161 86 162 84 163 83",
  volume = "m 55 160 b 54 160 52 160 50 160 b 43 160 39 160 36 159 b 31 158 27 156 24 152 b 21 148 20 144 20 140 l 20 100 b 20 97 21 94 22 91 b 24 88 26 86 28 84 b 32 81 36 80 40 80 l 55 80 l 87 39 b 90 35 93 33 97 32 b 101 30 104 30 108 32 b 111 33 114 35 117 38 b 119 42 120 46 120 50 l 120 190 b 120 193 120 196 119 198 b 117 203 114 206 109 208 b 104 210 99 210 94 208 b 92 206 89 204 87 201 m 40 100 l 40 140 b 42 140 45 140 49 140 b 54 140 58 140 60 140 b 63 140 66 141 68 144 l 100 185 l 100 55 l 68 96 b 66 99 63 100 60 100 b 58 100 54 100 49 100 b 45 100 42 100 40 100 m 179 40 b 180 40 182 41 184 42 b 185 43 186 45 188 46 l 189 47 b 195 53 200 59 205 66 b 211 76 215 87 218 98 b 220 110 221 121 219 133 b 218 145 214 156 209 166 b 204 176 197 185 189 193 l 188 194 b 186 196 184 197 183 198 b 181 200 178 200 176 200 b 174 200 172 199 170 197 b 168 195 167 193 167 191 b 167 189 167 186 169 185 b 169 183 171 182 174 179 l 176 178 l 180 173 b 187 166 192 158 195 148 b 199 139 200 130 200 120 b 200 111 199 103 196 95 b 193 86 189 79 184 72 b 182 68 179 65 176 62 l 173 60 b 172 59 171 58 170 57 b 169 56 168 55 168 53 b 167 51 167 49 168 46 b 169 44 170 42 172 41 b 174 40 177 40 179 40 m 152 70 b 154 71 156 72 159 74 b 160 75 162 77 165 80 b 170 86 174 93 177 101 b 179 109 180 117 180 126 b 179 134 176 142 173 149 b 170 154 167 158 163 162 b 157 168 153 170 149 170 b 146 170 143 168 142 165 b 140 162 140 160 141 156 b 141 155 142 154 143 153 b 143 153 144 152 145 151 l 147 149 b 151 146 154 141 157 136 b 159 131 160 126 160 120 b 160 114 159 109 157 104 b 154 99 151 94 147 91 l 145 89 b 144 88 143 87 143 87 b 142 86 141 85 141 84 b 140 81 140 79 141 77 b 141 74 143 73 145 71 b 147 70 149 70 152 70",
  muted = "m 183 198 b 183 198 183 198 183 198 b 181 199 180 200 179 200 b 176 200 174 200 171 198 b 169 196 167 194 167 191 b 167 189 168 186 169 184 l 155 169 l 154 169 l 151 170 b 149 170 146 170 144 168 b 142 167 141 165 141 163 b 140 160 140 158 141 155 l 120 134 l 120 190 b 120 194 120 197 118 200 b 116 204 112 207 107 209 b 102 210 97 209 93 207 b 91 205 89 203 87 201 l 55 160 l 40 160 b 36 160 32 159 28 156 b 26 154 24 152 22 149 b 21 146 20 143 20 140 l 20 100 b 20 95 22 90 25 87 b 28 83 32 81 37 80 b 40 80 44 80 50 80 l 55 80 l 60 74 l 23 37 b 22 36 21 34 20 33 b 20 30 20 27 21 25 b 23 22 25 20 29 20 b 32 20 35 21 37 23 l 217 203 b 219 205 220 207 220 209 b 220 212 219 214 218 216 b 217 218 215 219 213 220 b 211 220 209 220 208 220 b 206 219 204 218 203 217 m 40 100 l 40 140 b 42 140 45 140 49 140 b 54 140 58 140 60 140 b 63 140 66 141 68 144 l 100 185 l 100 114 l 74 88 l 72 91 b 70 94 68 96 67 97 b 65 99 63 100 60 100 b 58 100 54 100 49 100 b 45 100 42 100 40 100 m 179 40 b 182 41 185 44 190 48 b 194 52 197 56 200 60 b 208 70 214 82 217 95 b 221 109 221 122 219 135 b 218 143 216 151 213 158 l 213 158 b 211 163 209 166 208 167 b 207 169 204 171 202 171 b 198 171 196 170 193 168 b 191 165 190 162 191 159 b 191 158 192 155 194 152 l 194 150 l 197 144 b 199 137 200 130 200 122 b 201 115 200 108 198 100 b 195 88 189 77 180 67 l 176 62 l 173 60 b 172 59 171 58 170 57 b 169 56 168 55 168 53 b 167 51 167 49 168 46 b 169 44 170 42 172 41 b 174 40 177 40 179 40 m 152 70 b 153 70 155 71 157 72 b 158 73 159 74 161 76 l 161 76 b 167 82 172 88 175 96 b 178 103 180 110 180 118 b 180 123 180 127 179 131 b 178 135 176 137 173 138 b 170 140 168 140 165 138 b 164 138 162 137 161 135 b 160 134 160 132 159 131 b 159 130 159 128 160 126 l 160 123 b 160 121 160 118 160 115 b 159 110 157 105 155 100 b 153 97 150 93 147 91 l 145 89 b 144 88 142 86 142 86 b 141 84 140 83 140 81 b 140 78 141 75 143 73 b 146 70 148 70 152 70 m 100 55 b 100 55 100 55 100 55 b 99 56 98 57 97 58 b 96 59 96 59 95 60 b 92 61 89 61 86 59 b 83 57 81 55 81 52 b 81 50 81 48 82 46 b 82 45 83 43 85 42 l 87 39 b 89 36 92 34 95 32 b 98 31 101 30 105 31 b 110 32 113 34 116 37 b 119 41 120 45 120 50 l 120 70 b 120 74 118 77 115 79 b 113 80 110 80 108 80 b 105 79 104 78 102 76 b 101 74 100 72 100 70",
  subtitles = "m 159 80 b 164 81 169 83 173 87 b 177 91 179 96 180 102 b 180 105 180 107 179 109 b 178 111 177 112 176 113 b 174 114 173 115 171 115 b 169 115 167 115 166 114 b 164 113 163 112 162 111 b 161 110 161 109 160 106 b 160 104 159 102 159 102 b 158 100 156 100 154 100 b 153 100 152 101 151 102 b 150 103 150 104 150 105 l 150 135 b 150 137 151 139 153 140 b 155 141 156 140 158 139 b 159 138 159 138 159 137 b 160 137 160 136 160 135 l 160 134 b 161 130 163 127 166 126 b 167 125 169 125 171 125 b 173 125 174 126 176 127 b 179 129 180 133 180 138 b 179 145 176 150 171 154 b 166 158 160 160 154 160 b 147 160 142 157 137 152 b 133 148 130 142 130 135 l 130 105 b 130 100 132 95 134 91 b 137 87 140 84 144 82 b 149 80 154 80 159 80 m 89 80 b 94 81 99 83 103 87 b 107 91 109 96 110 102 b 110 105 110 107 109 109 b 108 111 107 112 106 113 b 104 114 103 115 101 115 b 99 115 97 115 96 114 b 94 113 93 112 92 111 b 91 110 91 109 90 106 b 90 104 89 102 89 102 b 88 100 86 100 84 100 b 83 100 81 101 81 102 b 80 103 80 104 80 105 l 80 135 b 80 137 81 139 83 140 b 85 141 86 140 88 139 b 89 138 89 138 89 137 b 90 137 90 136 90 135 l 90 134 b 91 130 93 127 96 126 b 97 125 99 125 101 125 b 103 125 104 126 106 127 b 109 129 110 133 110 138 b 109 145 106 150 101 154 b 96 158 90 160 84 160 b 77 160 72 157 67 152 b 63 148 60 142 60 135 l 60 105 b 60 100 62 95 64 91 b 67 87 70 84 75 82 b 79 80 84 80 89 80 m 191 40 b 199 41 206 44 211 49 b 217 55 220 62 220 70 l 220 170 b 220 174 219 178 217 182 b 216 186 214 189 211 192 b 205 197 198 200 190 200 l 50 200 b 46 200 42 199 38 198 b 34 196 31 194 28 191 b 23 185 20 178 20 170 l 20 70 b 20 62 23 55 29 49 b 34 43 41 40 50 40 l 190 40 m 50 60 b 47 60 45 61 43 63 b 41 65 40 67 40 70 l 40 170 b 40 173 41 175 43 177 b 45 179 47 180 50 180 l 190 180 b 193 180 196 178 198 176 b 199 174 200 172 200 170 l 200 70 b 200 67 199 65 197 63 b 195 61 193 60 190 60",
  check = "m 22 128 l 50 100 l 95 145 l 190 50 l 218 78 l 95 201",
  full = "m 203 150 b 205 151 207 152 208 154 b 209 156 210 158 210 160 l 210 180 b 210 188 207 196 201 201 b 196 207 188 210 180 210 l 160 210 b 157 210 155 209 153 207 b 152 206 151 204 150 203 b 150 201 150 199 150 198 b 151 195 152 194 154 192 b 156 191 158 190 160 190 l 180 190 b 183 190 185 189 187 187 b 189 185 190 183 190 180 l 190 160 b 190 158 191 156 192 154 b 194 152 195 151 198 150 b 199 150 201 150 203 150 m 42 150 b 45 151 46 152 48 154 b 49 156 50 158 50 160 l 50 180 b 50 183 51 185 53 187 b 55 189 57 190 60 190 l 80 190 b 82 190 84 190 85 191 b 87 193 88 194 89 197 b 90 199 90 201 89 203 b 88 206 87 207 85 209 b 84 209 82 210 80 210 l 60 210 b 52 210 44 207 39 201 b 33 196 30 188 30 180 l 30 160 b 30 157 31 154 34 152 b 36 150 39 149 42 150 m 181 30 b 189 31 196 34 201 39 b 207 45 210 52 210 60 l 210 80 b 210 82 209 84 208 86 b 207 88 205 89 203 90 b 200 90 197 90 195 89 b 192 87 190 84 190 80 l 190 60 b 190 57 189 55 187 53 b 185 51 183 50 180 50 l 160 50 b 156 50 153 48 151 45 b 150 43 150 42 150 40 b 150 37 151 35 153 33 b 155 31 157 30 160 30 l 180 30 m 83 30 b 85 31 87 33 89 35 b 90 37 90 40 90 43 b 89 45 87 47 85 49 b 84 50 82 50 80 50 l 60 50 b 57 50 55 51 53 53 b 51 55 50 57 50 60 l 50 80 b 50 83 49 85 47 87 b 45 89 43 90 40 90 b 37 90 35 89 33 87 b 31 85 30 83 30 80 l 30 60 b 30 52 33 44 39 39 b 44 33 52 30 60 30 l 80 30",
  window = "m 71 140 b 79 141 86 144 91 149 b 97 155 100 162 100 170 l 100 190 b 100 192 99 194 98 196 b 97 198 95 199 93 200 b 90 200 87 200 85 199 b 82 197 80 194 80 190 l 80 170 b 80 167 79 165 77 163 b 75 161 73 160 70 160 l 50 160 b 46 160 43 158 41 155 b 40 153 40 152 40 150 b 40 147 41 145 43 143 b 45 141 47 140 50 140 l 70 140 m 192 140 b 195 141 197 143 198 145 b 200 147 200 150 200 153 b 199 155 198 157 195 159 b 194 159 192 160 190 160 l 170 160 b 167 160 165 161 163 163 b 161 165 160 167 160 170 l 160 190 b 160 193 159 195 157 197 b 155 199 153 200 150 200 b 147 200 145 199 143 197 b 141 195 140 193 140 190 l 140 170 b 140 161 143 154 149 149 b 154 143 161 140 170 140 l 190 140 m 93 40 b 95 41 97 42 98 44 b 99 46 100 48 100 50 l 100 70 b 100 79 97 86 91 91 b 86 97 79 100 70 100 l 50 100 b 47 100 45 99 43 97 b 42 96 41 94 40 93 b 40 91 40 89 40 87 b 41 85 42 83 44 82 b 46 81 48 80 50 80 l 70 80 b 73 80 75 79 77 77 b 79 75 80 73 80 70 l 80 50 b 80 48 81 46 82 44 b 83 42 85 41 87 40 b 89 40 91 40 93 40 m 153 40 b 155 41 157 42 158 44 b 159 46 160 48 160 50 l 160 70 b 160 73 161 75 163 77 b 165 79 167 80 170 80 l 190 80 b 192 80 194 81 195 81 b 197 83 199 84 199 87 b 200 89 200 91 199 93 b 199 96 197 97 195 99 b 194 99 192 100 190 100 l 170 100 b 161 100 154 97 149 91 b 143 86 140 79 140 70 l 140 50 b 140 47 142 44 144 42 b 147 40 149 40 153 40",
}

mp.set_property("osc", "no") -- mpv's own controls
mp.set_property("osd-bar", "no")

local overlay = mp.create_osd_overlay("ass-events")
local next_ep, opening_next = nil, false
local times = {} -- op and ed: { from, to, length of the video they were measured on or nil }
local awake = false -- the mouse moved a moment ago
local mouse = { x = -1, y = -1 } -- in our measure
local held = nil -- what is being dragged: { key = "seek" or "volume", at = 0 to 1 }
local moved = false -- the mouse moved since the last drawing
local menu = nil -- the row lit in the list of subtitles, while it is open
local W = 1280
local targets, lines, drawn = {}, {}, ""

local num = mp.get_property_number

-- Opens the next episode. mpv.mjs answers with "anichip-next" when it is done, or could not.
local function go_next()
  if not next_ep or opening_next then return end
  opening_next = true
  mp.commandv("script-message", "anichip-open-next")
end

-- The part of the episode being played, when its times are for this video.
local function playing(part, now, length)
  local t = times[part]
  if not t or (t[3] and math.abs(t[3] - length) > 5) then return nil end
  return now >= t[1] and now < t[2] - 1 and t or nil
end

local function clock(s)
  s = math.max(0, math.floor(s))
  local h, m = math.floor(s / 3600), math.floor(s / 60) % 60
  return h > 0 and string.format("%d:%02d:%02d", h, m, s % 60) or string.format("%d:%02d", m, s % 60)
end

-- Drawing. `alpha` goes from 0 (solid) to 255 (invisible), as in ASS.
local function shape(x, y, path, color, alpha, scale)
  lines[#lines + 1] = string.format("{\\an7\\pos(%.2f,%.2f)\\bord0\\shad0\\fscx%.2f\\fscy%.2f\\1c&H%s&\\1a&H%02X&\\p1}%s{\\p0}",
    x, y, scale or 100, scale or 100, color, alpha or 0, path)
end
local function rounded(x, y, w, h, color, alpha, r)
  r = r or math.min(w, h) / 2
  local c = r * 0.448 -- where the curve of a quarter circle bends
  shape(x, y, string.format("m %.2f 0 l %.2f 0 b %.2f 0 %.2f %.2f %.2f %.2f l %.2f %.2f b %.2f %.2f %.2f %.2f %.2f %.2f l %.2f %.2f b %.2f %.2f 0 %.2f 0 %.2f l 0 %.2f b 0 %.2f %.2f 0 %.2f 0",
    r, w - r, w - c, w, c, w, r, w, h - r, w, h - c, w - c, h, w - r, h, r, h, c, h, h - c, h - r, r, c, c, r), color, alpha)
end
local function text(x, y, align, size, color, words, extra)
  words = words:gsub("\\", "\\\239\187\191"):gsub("{", "\\{")
  lines[#lines + 1] = string.format("{\\an%d\\pos(%.2f,%.2f)\\bord0\\shad0\\q2\\fnSegoe UI Semibold\\b0\\fs%d\\1c&H%s&%s}%s",
    align, x, y, size, color, extra or "", words)
end
local function shade(y0, y1)
  lines[#lines + 1] = string.format("{\\an7\\pos(-200,%d)\\bord0\\shad0\\blur45\\1c&H%s&\\1a&H28&\\p1}m 0 0 l %.0f 0 %.0f %d 0 %d{\\p0}",
    y0, DARK, W + 400, W + 400, y1 - y0, y1 - y0)
end
local ruler, widths = mp.create_osd_overlay("ass-events"), {}
ruler.compute_bounds, ruler.hidden = true, true
local function width(words, size)
  local key = size .. words
  if not widths[key] then
    ruler.res_x, ruler.res_y = 1280, 720
    ruler.data = string.format("{\\an7\\pos(0,0)\\bord0\\shad0\\q2\\fnSegoe UI Semibold\\b0\\fs%d}%s", size, words)
    local box = ruler:update()
    if not box or not box.x1 then return #words * size / 2 end
    widths[key] = box.x1
  end
  return widths[key]
end
local function icon(name, cx, cy, size, color)
  shape(cx - size / 2, cy - size / 2, ICONS[name], color, 0, size / 240 * 100)
end

local function over(t) return mouse.x >= t.x0 and mouse.x <= t.x1 and mouse.y >= t.y0 and mouse.y <= t.y1 end
-- Something to click. Returns if the mouse is on it.
local function target(x0, y0, x1, y1, run, key)
  local t = { x0 = x0, y0 = y0, x1 = x1, y1 = y1, run = run, key = key }
  targets[#targets + 1] = t
  return awake and over(t)
end

-- The buttons at the top right, from the right to the left. Returns where the last one starts.
local function top_buttons(now, length)
  local list = {}
  if opening_next then
    list[1] = { "Opening..." }
  elseif now and length then
    local op, ed = playing("op", now, length), playing("ed", now, length)
    local skip = function(t) return function() mp.commandv("seek", t[2], "absolute+exact") end end
    if next_ep and (ed or length - now <= LAST) then list[1] = { "Next episode", go_next, true } end
    if ed and ed[2] < length - TAIL then list[#list + 1] = { "Skip ending", skip(ed) } end
    if op and (awake or now < op[1] + SKIP_SHOWN) then list[#list + 1] = { "Skip opening", skip(op) } end
  end
  local x = W - EDGE
  for _, b in ipairs(list) do
    local words, run, main = b[1], b[2], b[3]
    local w = width(words, 20) + 40
    x = x - w
    local lit = target(x, EDGE, x + w, EDGE + PILL, run) and run
    if main then rounded(x, EDGE, w, PILL, lit and "FFFFFF" or TEXT, 0)
    else rounded(x, EDGE, w, PILL, lit and FILL_3 or FILL, lit and 0 or 40) end
    text(x + w / 2, EDGE + PILL / 2, 5, 20, main and DARK or TEXT, words)
    x = x - 10
  end
  return x
end

local function slider(key, x, y, w, part, cached, thick)
  local hover = target(x - 6, y - 12, x + w + 6, y + 12, nil, key) or (held and held.key == key)
  if held and held.key == key then part = held.at end
  local h = hover and thick + 2 or thick
  rounded(x, y - h / 2, w, h, TEXT, 200)
  if cached and cached > part then rounded(x, y - h / 2, math.max(h, w * cached), h, TEXT, 165) end
  if part > 0 then rounded(x, y - h / 2, math.max(h, w * part), h, TEXT, 0) end
  if hover then rounded(x + w * part - 7, y - 7, 14, 14, "FFFFFF", 0) end
  targets[#targets].from, targets[#targets].width = x, w
  return hover
end

-- The list of subtitles: "Off" and every language of the episode, by name.
local ROWS, ROW = 11, 34
local function subtitles()
  local list = {}
  for _, t in ipairs(mp.get_property_native("track-list") or {}) do
    if t.type == "sub" then list[#list + 1] = { id = t.id, name = ((t.title or t.lang or "Track " .. t.id):gsub("%.vtt$", "")), on = t.selected } end
  end
  table.sort(list, function(a, b) return a.name < b.name end)
  local visible, any = mp.get_property_bool("sub-visibility"), false
  for _, s in ipairs(list) do
    s.on = s.on and visible
    any = any or s.on
  end
  table.insert(list, 1, { name = "Off", on = not any })
  return list
end
local function close_menu()
  menu = nil
  for _, key in ipairs({ "up", "down", "left", "right", "enter", "esc" }) do mp.remove_key_binding("menu-" .. key) end
end
local function choose(s)
  if s.id then mp.set_property_number("sid", s.id) end
  mp.set_property_bool("sub-visibility", s.id ~= nil)
  close_menu()
end
local redraw -- draw, below
local function open_menu()
  local list = subtitles()
  for i, s in ipairs(list) do if s.on then menu = i end end
  local function key(name, run)
    mp.add_forced_key_binding(name, "menu-" .. name, function() run(); redraw() end, { repeatable = true })
  end
  local function by(n) return function() menu = math.max(1, math.min(#list, menu + n)) end end
  key("up", by(-1))
  key("down", by(1))
  key("left", by(-ROWS))
  key("right", by(ROWS))
  key("enter", function() choose(list[menu]) end)
  key("esc", close_menu)
end
local function draw_menu()
  local list = subtitles()
  local w = 0
  for _, s in ipairs(list) do w = math.max(w, width(s.name, 18) + 62) end
  local columns, rows = math.ceil(#list / ROWS), math.min(#list, ROWS)
  local x0, y0 = W - EDGE - columns * w - 16, 720 - 96 - rows * ROW - 16
  rounded(x0, y0, columns * w + 16, rows * ROW + 16, FILL, 10, 14)
  for i, s in ipairs(list) do
    local x, y = x0 + 8 + math.floor((i - 1) / ROWS) * w, y0 + 8 + (i - 1) % ROWS * ROW
    if target(x, y, x + w, y + ROW, function() choose(s) end) and moved then menu = i end
    if menu == i then rounded(x, y, w, ROW, TEXT, 215, 8) end
    if s.on then icon("check", x + 20, y + ROW / 2, 16, "FFFFFF") end
    text(x + 38, y + ROW / 2, 4, 18, (s.on or menu == i) and "FFFFFF" or MUTED, s.name)
  end
  target(x0, y0, W - EDGE, 720 - 96, function() end) -- its border, so a near miss does not close it
end

local shown_name = nil -- the title chosen in anichip, when it is not the one in media-title

local function controls(now, length, title_end)
  -- The picture gets darker towards the edges, so white can be read on any scene.
  shade(-220, 60)
  shade(720 - 80, 720 + 220)

  local name = mp.get_property("media-title", "")
  local show, ep = name:match("^(.*) Episode ([%d%.]+)$")
  local clip = string.format("\\clip(0,0,%.0f,720)", title_end)
  text(EDGE, EDGE - 4, 7, 26, TEXT, shown_name or show or name, clip)
  if ep then text(EDGE, EDGE + 25, 7, 19, MUTED, "Episode " .. ep, clip) end

  local y = 720 - 34
  if length then
    local bar = 720 - 74
    local cached = (num("demuxer-cache-time") or 0) / length
    local x, w = EDGE, W - EDGE * 2
    if slider("seek", x, bar, w, math.min(1, now / length), math.min(1, cached), 4) then
      local part = math.max(0, math.min(1, (mouse.x - x) / w))
      local at = math.max(x + 32, math.min(x + w - 32, mouse.x))
      rounded(at - 32, bar - 44, 64, 28, FILL, 20)
      text(at, bar - 30, 5, 17, TEXT, clock(part * length))
    end
  end

  local x = EDGE - 8
  local function press(name_, run, size)
    local on = target(x, y - 20, x + 40, y + 20, run)
    if on then rounded(x, y - 20, 40, 40, TEXT, 215) end
    icon(name_, x + 20, y, size or 25, on and "FFFFFF" or TEXT)
    x = x + 44
  end
  press(mp.get_property_bool("pause") and "play" or "pause", function()
    if mp.get_property_bool("eof-reached") then mp.commandv("seek", 0, "absolute") end
    mp.commandv("cycle", "pause")
  end, 29)
  press("back", function() mp.commandv("seek", -10, "relative+exact") end)
  press("forward", function() mp.commandv("seek", 10, "relative+exact") end)
  local muted, volume = mp.get_property_bool("mute"), num("volume") or 100
  press((muted or volume == 0) and "muted" or "volume", function() mp.commandv("cycle", "mute") end)
  if W > 760 then
    slider("volume", x + 6, y, 84, muted and 0 or math.min(1, volume / 100), nil, 4)
    x = x + 106
  end
  if length then text(x + 6, y, 4, 19, MUTED, clock(held and held.key == "seek" and held.at * length or now) .. " / " .. clock(length)) end

  x = W - EDGE + 8 - 40
  press(mp.get_property_bool("fullscreen") and "window" or "full", function() mp.commandv("cycle", "fullscreen") end)
  if mp.get_property("track-list", ""):find('"type":"sub"', 1, true) then
    local lang = mp.get_property_bool("sub-visibility") and mp.get_property("current-tracks/sub/title") or nil
    local words = lang and lang:gsub("%.vtt$", "") or "Off"
    local w = W > 760 and 50 + width(words, 18) or 40
    x = W - EDGE - 36 - w
    local on = target(x, y - 20, x + w, y + 20, open_menu) or menu
    if on then rounded(x, y - 20, w, 40, TEXT, 215) end
    icon("subtitles", x + 21, y, 25, on and "FFFFFF" or TEXT)
    if W > 760 then text(x + 38, y, 4, 18, on and "FFFFFF" or MUTED, words) end
  end
end

-- Clicks on our own things come here; everywhere else they do what they always did in mpv.
local function area(name, on, x0, y0, x1, y1, k)
  if not on then return mp.disable_key_bindings(name) end
  mp.set_mouse_area(x0 * k, y0 * k, x1 * k, y1 * k, name)
  mp.enable_key_bindings(name)
end

-- The subtitles go above the bar while it is there.
local margin = num("sub-margin-y") or 22
local lifted = false
local function lift(on)
  if on == lifted then return end
  lifted = on
  mp.set_property_number("sub-margin-y", margin + (on and 76 or 0))
end

local function draw()
  local w, h = mp.get_osd_size()
  if not w or h == 0 then return end
  local k = h / 720
  W, targets, lines = w / k, {}, {}
  local now, length = num("time-pos"), num("duration")
  local busy = not now or mp.get_property_bool("paused-for-cache")

  local left = top_buttons(now, length)
  lift(awake or held ~= nil or menu ~= nil)
  local tops, top_lines = #targets, lines
  lines = {}
  if awake or held or menu then controls(now or 0, now and length, left) end
  if menu then draw_menu() end
  moved = false
  if busy then text(W / 2, 360, 5, 24, TEXT, "Loading...", "\\bord1\\3c&H0C0B0B&") end
  for _, line in ipairs(top_lines) do lines[#lines + 1] = line end

  area("anichip-top", tops > 0, left, EDGE, W - EDGE, EDGE + PILL, k)
  area("anichip-bar", awake or held, 0, 720 - 92, W, 720, k)
  area("anichip-menu", menu, 0, 0, W, 720, k) -- a click anywhere else closes it
  local data = table.concat(lines, "\n")
  if data .. w .. "x" .. h == drawn then return end
  drawn = data .. w .. "x" .. h
  if data == "" then return overlay:remove() end
  overlay.res_x, overlay.res_y, overlay.data = W, 720, data
  overlay:update()
end

redraw = draw

local rest = mp.add_timeout(AWAY, function() awake = false; draw() end)
rest:kill()
local function wake()
  awake = true
  rest:kill()
  rest:resume()
end

local function follow(pos)
  local _, h = mp.get_osd_size()
  if not pos or not h or h == 0 then return end
  mouse = { x = pos.x * 720 / h, y = pos.y * 720 / h }
  if held then held.at = math.max(0, math.min(1, (mouse.x - held.from) / held.width)) end
  if held and held.key == "volume" then
    mp.set_property_bool("mute", false)
    mp.set_property_number("volume", math.floor(held.at * 100 + 0.5))
  end
end

local function down()
  follow(mp.get_property_native("mouse-pos"))
  wake()
  local open = menu
  if open then close_menu() end
  for _, t in ipairs(targets) do
    if over(t) and not (open and t.run == open_menu) then
      if t.key then
        held = { key = t.key, from = t.from, width = t.width }
        follow(mp.get_property_native("mouse-pos"))
      elseif t.run then t.run() end
      break
    end
  end
  draw()
end
local function up()
  if not held then return end
  follow(mp.get_property_native("mouse-pos"))
  local length = num("duration")
  if held.key == "seek" and length then mp.commandv("seek", held.at * length, "absolute+exact") end
  held = nil
  draw()
end
for _, name in ipairs({ "anichip-top", "anichip-bar", "anichip-menu" }) do
  mp.set_key_bindings({ { "mbtn_left", up, down }, { "mbtn_left_dbl", "ignore" } }, name, "force")
end

-- A click on the picture. An input.conf that gives the left button something else wins over this.
mp.add_key_binding("mbtn_left", "click-pause", function() mp.commandv("cycle", "pause") end)
mp.add_key_binding("n", "next-episode", function() go_next(); draw() end)
mp.add_key_binding("j", "subtitles", function()
  if menu then close_menu() else open_menu() end
  wake()
  draw()
end)
mp.add_key_binding("enter", "skip", function()
  local now, length = num("time-pos"), num("duration")
  local t = now and length and (playing("op", now, length) or playing("ed", now, length))
  if t and t[2] < length - TAIL then mp.commandv("seek", t[2], "absolute+exact") end
end)

mp.register_script_message("anichip-next", function(ep)
  next_ep, opening_next = ep ~= "" and ep or nil, false
  draw()
end)
mp.register_script_message("anichip-name", function(name)
  shown_name = name
  draw()
end)
mp.register_script_message("anichip-times", function(json)
  times = utils.parse_json(json) or {}
  draw()
end)

mp.observe_property("mouse-pos", "native", function(_, pos)
  if not pos or not pos.hover then return end
  moved = true
  follow(pos)
  wake()
  draw()
end)
-- Back and forward with the keys: show where it went.
mp.observe_property("seeking", "bool", function(_, on) if on and num("time-pos") then wake() end draw() end)
for _, name in ipairs({ "time-pos", "osd-dimensions", "pause", "paused-for-cache", "mute", "volume", "fullscreen", "track-list", "sub-visibility" }) do
  mp.observe_property(name, "native", draw)
end
