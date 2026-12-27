"""Anonymous playback-model request framing for the native /sign-v5 signer.

build_playback_v5() validates the anonymous SDK device context, builds the
canonical base URL + gzip JSON body + content headers (everything except the
security headers). The native signer appends ts/_rticket and returns the
signed headers (x-argus/x-gorgon/x-helios/x-khronos/x-ladon/x-medusa...).
"""
import gzip
import json
import re
import secrets
from urllib.parse import quote, urlencode

HOST = 'api5-normal-sinfonlinea.fqnovel.com'
PATH = '/novel/player/multi_video_model/player/v1'
# 上游 1.5.52 实测：player/v1 返回 HTTP 200 空正文后，会自动换到这条兼容路由
# POST /novel/player/multi_video_model/v1/（mixed_video_id_map 键是内容类型，1=短剧）。
MULTI_PATH = '/novel/player/multi_video_model/v1/'


def legacy_multi_playback(base_url, headers, video):
    """Build the fallback multi-model request (body differs from player/v1)."""
    url = base_url.replace(PATH, MULTI_PATH, 1)
    payload = {'biz_param': {
        'detail_page_version': 0, 'device_level': 3, 'disable_digg_stat': False,
        'disable_video_relate_book': False, 'need_all_video_definition': True,
        'need_mp4_align': False, 'use_os_player': False, 'use_server_dns': False,
        'video_platform': 1024},
        'mixed_video_id_map': {'1': [video]}}
    body = gzip.compress(json.dumps(payload, separators=(',', ':')).encode(), mtime=0)
    return url, dict(headers), body


def build_playback_v5(context, video, milliseconds):
    if not isinstance(context, dict) or not isinstance(context.get('params'), dict):
        raise ValueError('invalid-playback-context')
    cookies = context.get('cookies', {})
    if not isinstance(cookies, dict) or cookies.get('store-region-src') == 'uid':
        raise ValueError('anonymous-playback-required')
    if not isinstance(video, str) or not re.fullmatch(r'[1-9][0-9]{7,23}', video):
        raise ValueError('invalid-video-identity')
    if type(milliseconds) is not int or not 0 <= milliseconds // 1000 <= 0xffffffff:
        raise ValueError('invalid-playback-time')
    params = dict(context['params'])
    if params.get('aid') != '8662':
        raise ValueError('invalid-playback-application')
    for name in ('device_id', 'iid'):
        if not isinstance(params.get(name), str) or not re.fullmatch(r'[1-9][0-9]{4,29}', params[name]):
            raise ValueError('invalid-playback-identity')
    for name in ('cdid', 'device_type', 'device_brand', 'os_version', 'os_api', 'dpi', 'resolution'):
        value = params.get(name)
        if not isinstance(value, str) or not value or len(value) > 256 or any(ord(c) < 32 or ord(c) > 126 for c in value):
            raise ValueError('invalid-playback-profile')
    params.update(version_code='74732', version_name='7.4.7.32', update_version_code='74732',
                  manifest_version_code='74732', device_platform='android', os='Android',
                  # 上游 1.5.44 对齐的官方 7.4.7.32 播放画像。
                  device_type='V2364A', device_brand='vivo', os_version='15', os_api='35',
                  resolution='1440*2560', dpi='640', channel='seo_laxin_pc_android', language='zh',
                  rom_version='V417IR release-keys', is_64_runtime='true', is_64_device='true',
                  is_x86_device='false', dragon_device_type='phone', pv_player='74732',
                  compliance_status='0', need_personal_recommend='1', player_so_load='1',
                  is_android_pad_screen='0', host_abi='arm64-v8a', ac='wifi', app_name='novelread')
    names = ('device_platform os ssmix cdid channel aid app_name version_code version_name '
             'manifest_version_code update_version_code resolution dpi device_type device_brand '
             'language os_api os_version ac is_64_runtime is_64_device host_abi dragon_device_type '
             'pv_player is_x86_device compliance_status need_personal_recommend player_so_load '
             'is_android_pad_screen rom_version iid device_id klink_egdi').split()
    query = urlencode([(name, params[name]) for name in names if params.get(name)], quote_via=quote, safe='*').encode('ascii')
    # 7.4.7.32 player 场景契约（上游 1.5.44）：保留当前一集与全部清晰度定义。
    payload = {'biz_param': {
        'detail_page_version': 0, 'device_level': 3, 'disable_digg_stat': False,
        'disable_video_relate_book': False, 'need_all_video_definition': True,
        'need_mp4_align': False, 'use_os_player': False, 'use_server_dns': True,
        'use_server_dns_scene': 'cold_start_stage', 'video_platform': 1024},
        'mixed_video_id_map': {'1004': [video]}, 'dr_scene': 'player'}
    body = gzip.compress(json.dumps(payload, separators=(',', ':')).encode(), mtime=0)
    base_url = 'https://' + HOST + PATH + '?' + query.decode('ascii')
    headers = {'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip',
        'Accept': 'application/json; charset=utf-8,application/x-protobuf', 'Accept-Encoding': 'gzip',
        'User-Agent': 'com.phoenix.read/74732 (Linux; U; Android 15; zh_CN_#Hans; V2364A; Build/V417IR;tt-ok/3.12.13.20)',
        'X-Reading-Request': f'{milliseconds}-{100000000 + secrets.randbelow(900000000)}',
        'X-TT-Store-Region': 'cn-sc', 'X-TT-Store-Region-Src': 'uid',
        'X-SS-REQ-TICKET': str(milliseconds), 'lc': '101', 'passport-sdk-version': '5051452',
        'sdk-version': '2', 'x-xs-from-web': '0', 'x-vc-bdturing-sdk-version': '4.0.3.cn'}
    # 注：抓包确认上游播放模型请求不带 Cookie（设备身份全在 query 里）。
    return base_url, headers, body
