#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Sinh trọn bộ 190 file giọng đọc MP3 Tiếng Việt bản xứ chuẩn tự nhiên (95 câu x 2 giọng Nam & Nữ):
  - Ưu tiên 1: Ghép lô (batch) qua 1 luồng WebSocket duy nhất của Microsoft Neural Vietnamese
    (vi-VN-NamMinhNeural cho Nam & vi-VN-HoaiMyNeural cho Nữ) rồi cắt chính xác theo khung CBR MP3
    dựa trên SentenceBoundary (chỉ tốn 4-6 kết nối thay vì 190 kết nối lẻ -> nhanh gấp 30 lần, không bị chặn IP).
  - Ưu tiên 2 (Dự phòng tức thì nếu máy chủ Edge đang giới hạn IP tạm thời):
    Google Translate Tiếng Việt Neural MP3 (tl=vi).
"""

import asyncio
import os
import urllib.parse
import urllib.request
import edge_tts

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MALE_DIR = os.path.join(ROOT_DIR, "assets", "voices", "male")
FEMALE_DIR = os.path.join(ROOT_DIR, "assets", "voices", "female")

VOICE_MALE = "vi-VN-NamMinhNeural"
VOICE_FEMALE = "vi-VN-HoaiMyNeural"

# CBR 48kbps mono 24kHz MPEG-2 Layer III: 6000 bytes/giây, mỗi frame 24ms đúng 144 bytes (0xFF 0xF3)
BYTES_PER_SEC = 6000
MP3_FRAME_SIZE = 144

CARD_CALLOUTS = [
    ("single_3", "Ba!"),
    ("single_4", "Bốn!"),
    ("single_5", "Năm!"),
    ("single_6", "Sáu!"),
    ("single_7", "Bảy!"),
    ("single_8", "Tám!"),
    ("single_9", "Chín!"),
    ("single_10", "Mười!"),
    ("single_J", "Bồi!"),
    ("single_Q", "Đầm!"),
    ("single_K", "Già!"),
    ("single_A", "Át!"),
    ("single_2", "Heo!"),
    ("pair_3", "Đôi ba!"),
    ("pair_4", "Đôi bốn!"),
    ("pair_5", "Đôi năm!"),
    ("pair_6", "Đôi sáu!"),
    ("pair_7", "Đôi bảy!"),
    ("pair_8", "Đôi tám!"),
    ("pair_9", "Đôi chín!"),
    ("pair_10", "Đôi mười!"),
    ("pair_J", "Đôi bồi!"),
    ("pair_Q", "Đôi đầm!"),
    ("pair_K", "Đôi già!"),
    ("pair_A", "Đôi át!"),
    ("pair_2", "Đôi heo!"),
    ("triple_3", "Ba con ba!"),
    ("triple_4", "Ba con bốn!"),
    ("triple_5", "Ba con năm!"),
    ("triple_6", "Ba con sáu!"),
    ("triple_7", "Ba con bảy!"),
    ("triple_8", "Ba con tám!"),
    ("triple_9", "Ba con chín!"),
    ("triple_10", "Ba con mười!"),
    ("triple_J", "Ba con bồi!"),
    ("triple_Q", "Ba con đầm!"),
    ("triple_K", "Ba con già!"),
    ("triple_A", "Ba con át!"),
    ("triple_2", "Ba con heo!"),
    ("quad_3", "Tứ quý ba!"),
    ("quad_4", "Tứ quý bốn!"),
    ("quad_5", "Tứ quý năm!"),
    ("quad_6", "Tứ quý sáu!"),
    ("quad_7", "Tứ quý bảy!"),
    ("quad_8", "Tứ quý tám!"),
    ("quad_9", "Tứ quý chín!"),
    ("quad_10", "Tứ quý mười!"),
    ("quad_J", "Tứ quý bồi!"),
    ("quad_Q", "Tứ quý đầm!"),
    ("quad_K", "Tứ quý già!"),
    ("quad_A", "Tứ quý át!"),
    ("quad_2", "Tứ quý heo!"),
    ("straight_to_5", "Sảnh tới năm!"),
    ("straight_to_6", "Sảnh tới sáu!"),
    ("straight_to_7", "Sảnh tới bảy!"),
    ("straight_to_8", "Sảnh tới tám!"),
    ("straight_to_9", "Sảnh tới chín!"),
    ("straight_to_10", "Sảnh tới mười!"),
    ("straight_to_J", "Sảnh tới bồi!"),
    ("straight_to_Q", "Sảnh tới đầm!"),
    ("straight_to_K", "Sảnh tới già!"),
    ("straight_to_A", "Sảnh tới át!"),
    ("straight_dragon", "Sảnh rồng!"),
    ("three_pairs", "Ba đôi thông!"),
    ("four_pairs", "Bốn đôi thông!"),
    ("five_pairs", "Năm đôi thông!"),
    ("six_pairs", "Sáu đôi thông!"),
    ("chop_pig", "Chặt heo!"),
    ("chop_pair_pig", "Chặt đôi heo!"),
    ("chop_overlap", "Chặt chồng!"),
    ("pass", "Bỏ!"),
    ("no_card", "Không có!"),
    ("one_card_left", "Còn một lá!"),
    ("two_cards_left", "Còn hai lá!"),
    ("win", "Tới!"),
    ("instant_win", "Tới trắng!"),
    ("burn_pig", "Thối heo!"),
    ("cong", "Cóng luôn!"),
    ("new_round", "Chia bài!"),
    ("caro_win", "Thắng cờ rồi!"),
    ("caro_draw", "Hòa cờ!"),
]

EXPRESSIVE_LINES = [
    ("emote_laugh", "Há há há, đỡ sao nổi!"),
    ("emote_cry", "Hu hu hu, bài đen quá trời ơi..."),
    ("emote_hurry", "Đánh lẹ đi bạn ơi, ngủ gật hả?"),
    ("emote_cool", "Ái chà, trình là đây chứ đâu!"),
    ("emote_tease", "Lêu lêu, có ngon thì chặt đi!"),
    ("emote_angry", "Trời đất ơi, cay thiệt chứ!"),
    ("emote_shock", "Ối trời ơi, hàng ở đâu ra lắm vậy?"),
    ("emote_clap", "Hay quá bạn ơi, quá đỉnh luôn!"),
    ("chat_hurry", "Đánh lẹ đi bạn ơi!"),
    ("chat_pig", "Cho mình xin con heo nha!"),
    ("chat_bad", "Trời ơi, bài xấu quá trời luôn..."),
    ("chat_chop", "Chặt đẹp luôn, quá đã!"),
    ("chat_bomb", "Coi chừng nha, mình có hàng đó!"),
    ("chat_win", "Há há, ván này mình tới chắc rồi!"),
]


def normalize_single_sentence(raw_text):
    t = raw_text.strip()
    # Đảm bảo mỗi mục chỉ là ĐÚNG 1 câu duy nhất kết thúc bằng dấu chấm để SentenceBoundary khớp 1-1
    t = t.replace("!", ",").replace("?", ",").replace("...", ",")
    t = t.rstrip(" ,.") + "."
    return t


def find_nearest_mp3_frame_sync(audio_bytes, approx_offset):
    total = len(audio_bytes)
    pos = max(0, min(total, (approx_offset // MP3_FRAME_SIZE) * MP3_FRAME_SIZE))
    if pos < total - 1 and audio_bytes[pos] == 0xFF and (audio_bytes[pos + 1] & 0xE0) == 0xE0:
        return pos
    # Quét lân cận +-300 bytes tìm header đồng bộ MP3 (0xFF 0xF3 / 0xFF 0xFB)
    for delta in range(0, 320):
        for candidate in (approx_offset - delta, approx_offset + delta):
            if 0 <= candidate < total - 1:
                if audio_bytes[candidate] == 0xFF and (audio_bytes[candidate + 1] & 0xE0) == 0xE0:
                    return candidate
    return max(0, min(total, approx_offset))


async def synth_batch_via_edge(voice_name, items):
    """
    items: list of (out_path, raw_text)
    Ghép tối đa 25 câu vào 1 kết nối WebSocket duy nhất rồi cắt chính xác theo SentenceBoundary!
    """
    sentences = [normalize_single_sentence(txt) for _, txt in items]
    joined_prompt = "\n".join(sentences)

    communicate = edge_tts.Communicate(
        text=joined_prompt,
        voice=voice_name,
        boundary="SentenceBoundary",
    )
    audio_buf = bytearray()
    boundaries = []

    async for msg in communicate.stream():
        if msg["type"] == "audio":
            audio_buf.extend(msg["data"])
        elif msg["type"] == "SentenceBoundary":
            boundaries.append(msg)

    if len(boundaries) != len(items) or len(audio_buf) < 500:
        return False

    audio_bytes = bytes(audio_buf)
    total_len = len(audio_bytes)

    for i, (out_path, _) in enumerate(items):
        start_sec = boundaries[i]["offset"] / 10_000_000.0
        # Lùi nhẹ 15ms để không cụt phụ âm đầu
        start_approx = max(0, int((start_sec - 0.015) * BYTES_PER_SEC))
        if i + 1 < len(boundaries):
            next_sec = boundaries[i + 1]["offset"] / 10_000_000.0
            end_approx = min(total_len, int((next_sec - 0.015) * BYTES_PER_SEC))
        else:
            end_approx = total_len

        s_idx = find_nearest_mp3_frame_sync(audio_bytes, start_approx)
        e_idx = total_len if i + 1 == len(boundaries) else find_nearest_mp3_frame_sync(audio_bytes, end_approx)

        clip_data = audio_bytes[s_idx:e_idx]
        if len(clip_data) >= 576:
            with open(out_path, "wb") as f:
                f.write(clip_data)

    return True


def fetch_google_vi_mp3(text, out_path):
    url = (
        "https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q="
        + urllib.parse.quote(text.strip())
    )
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        },
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = resp.read()
    if len(data) > 500:
        with open(out_path, "wb") as f:
            f.write(data)
        return True
    return False


async def fill_directory(voice_name, target_dir, all_lines):
    os.makedirs(target_dir, exist_ok=True)
    # Xóa các file 0-byte bị dở từ trước
    for fn in os.listdir(target_dir):
        fp = os.path.join(target_dir, fn)
        if fn.endswith(".mp3") and os.path.getsize(fp) <= 500:
            try:
                os.remove(fp)
            except OSError:
                pass

    missing = [
        (os.path.join(target_dir, f"{k}.mp3"), txt)
        for k, txt in all_lines
        if not (
            os.path.exists(os.path.join(target_dir, f"{k}.mp3"))
            and os.path.getsize(os.path.join(target_dir, f"{k}.mp3")) > 500
        )
    ]

    if not missing:
        return

    # 1. Thử ghép lô 20 câu / 1 kết nối qua Edge Neural Vietnamese
    chunk_size = 20
    for start in range(0, len(missing), chunk_size):
        chunk = missing[start : start + chunk_size]
        for attempt in range(2):
            try:
                ok = await synth_batch_via_edge(voice_name, chunk)
                if ok:
                    print(f"[{voice_name}] Batch {start}..{start + len(chunk)} OK via Edge Neural!")
                    break
            except Exception as e:
                print(f"[{voice_name}] Edge batch attempt {attempt + 1} notice: {type(e).__name__}")
                await asyncio.sleep(1.2)

    # 2. Kiểm tra các câu còn thiếu (nếu Edge vẫn đang cooldown IP) -> hoàn tất tức thì bằng Google Tiếng Việt Neural MP3
    still_missing = [
        (os.path.join(target_dir, f"{k}.mp3"), txt)
        for k, txt in all_lines
        if not (
            os.path.exists(os.path.join(target_dir, f"{k}.mp3"))
            and os.path.getsize(os.path.join(target_dir, f"{k}.mp3")) > 500
        )
    ]
    if still_missing:
        print(f"[{voice_name}] Completing {len(still_missing)} remaining clips via Google Vietnamese Neural TTS...")
        loop = asyncio.get_running_loop()
        sem = asyncio.Semaphore(6)

        async def dl_one(out_p, txt):
            async with sem:
                for att in range(3):
                    try:
                        done = await loop.run_in_executor(None, fetch_google_vi_mp3, txt, out_p)
                        if done:
                            return
                    except Exception:
                        await asyncio.sleep(0.5 * (att + 1))

        await asyncio.gather(*(dl_one(p, t) for p, t in still_missing))


async def main():
    all_lines = list(CARD_CALLOUTS) + list(EXPRESSIVE_LINES)
    await fill_directory(VOICE_MALE, MALE_DIR, all_lines)
    await fill_directory(VOICE_FEMALE, FEMALE_DIR, all_lines)

    male_files = [
        f for f in os.listdir(MALE_DIR)
        if f.endswith(".mp3") and os.path.getsize(os.path.join(MALE_DIR, f)) > 500
    ]
    female_files = [
        f for f in os.listdir(FEMALE_DIR)
        if f.endswith(".mp3") and os.path.getsize(os.path.join(FEMALE_DIR, f)) > 500
    ]
    total_bytes = sum(os.path.getsize(os.path.join(MALE_DIR, f)) for f in male_files) + sum(
        os.path.getsize(os.path.join(FEMALE_DIR, f)) for f in female_files
    )
    print(
        f"COMPLETE! Male: {len(male_files)} / {len(all_lines)}, Female: {len(female_files)} / {len(all_lines)}, Total size: {total_bytes / 1024:.1f} KB"
    )
    if len(male_files) != len(all_lines) or len(female_files) != len(all_lines):
        raise RuntimeError("Some MP3 files are still missing!")


if __name__ == "__main__":
    asyncio.run(main())
