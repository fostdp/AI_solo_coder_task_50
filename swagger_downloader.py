#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Swagger/OpenAPI JSON 下载工具
从指定的 Swagger URL 下载 OpenAPI JSON 文档并保存到本地文件。

支持:
- Swagger 2.0
- OpenAPI 3.0.x

用法:
    python swagger_downloader.py -u http://example.com/swagger.json
    python swagger_downloader.py -u http://example.com/v2/api-docs -o my-api.json
"""

import argparse
import json
import os
import sys
from urllib.parse import urlparse, urljoin

try:
    import requests
    REQUESTS_AVAILABLE = True
except ImportError:
    REQUESTS_AVAILABLE = False
    print("警告: requests 库未安装，将使用内置的 urllib")
    print("建议运行: pip install requests")
    from urllib import request
    from urllib.error import URLError, HTTPError


class SwaggerDownloader:
    """Swagger/OpenAPI 文档下载器"""

    def __init__(self, url, output=None, timeout=30, max_retries=0, incremental=False):
        self.url = url
        self.output = output or self._generate_default_filename(url)
        self.timeout = timeout
        self.max_retries = max_retries
        self.incremental = incremental
        self.spec = None
        self.existing_spec = None

    def _generate_default_filename(self, url):
        """从 URL 生成默认文件名"""
        parsed = urlparse(url)
        path_parts = parsed.path.split('/')
        
        for part in reversed(path_parts):
            if part:
                if part.endswith('.json'):
                    return part
                elif part == 'api-docs' or part == 'swagger':
                    return 'swagger.json'
        
        return 'swagger.json'

    def download(self):
        """下载 Swagger JSON（支持重试）"""
        print(f"正在下载: {self.url}")
        if self.max_retries > 0:
            print(f"最大重试次数: {self.max_retries}")
        print("-" * 50)

        attempt = 0
        last_error = None

        while attempt <= self.max_retries:
            try:
                if attempt > 0:
                    print(f"\n第 {attempt + 1} 次尝试...")

                if REQUESTS_AVAILABLE:
                    response = requests.get(
                        self.url,
                        timeout=self.timeout,
                        headers={
                            'Accept': 'application/json',
                            'User-Agent': 'SwaggerDownloader/1.0'
                        }
                    )
                    
                    if response.status_code != 200:
                        raise Exception(f"HTTP 状态码错误: {response.status_code} {response.reason}")
                    
                    try:
                        self.spec = response.json()
                    except json.JSONDecodeError as e:
                        raise Exception(f"响应不是有效的 JSON: {str(e)}")
                else:
                    req = request.Request(
                        self.url,
                        headers={
                            'Accept': 'application/json',
                            'User-Agent': 'SwaggerDownloader/1.0'
                        }
                    )
                    try:
                        with request.urlopen(req, timeout=self.timeout) as response:
                            data = response.read().decode('utf-8')
                            try:
                                self.spec = json.loads(data)
                            except json.JSONDecodeError as e:
                                raise Exception(f"响应不是有效的 JSON: {str(e)}")
                    except HTTPError as e:
                        raise Exception(f"HTTP 状态码错误: {e.code} {e.reason}")

                print(f"✓ 下载成功")
                self.spec = self._sanitize_spec(self.spec)
                return True

            except Exception as e:
                last_error = e
                attempt += 1
                if attempt <= self.max_retries:
                    print(f"  尝试 {attempt}/{self.max_retries + 1} 失败: {str(e)}")
                    print(f"  等待 1 秒后重试...")
                    import time
                    time.sleep(1)

        print(f"\n✗ 下载失败: {str(last_error)}")
        print(f"  共尝试了 {attempt} 次")
        self.spec = None
        return False

    def _sanitize_spec(self, spec):
        """清理和验证 spec 数据"""
        if not isinstance(spec, dict):
            raise Exception("响应数据不是有效的 JSON 对象")
        
        if 'swagger' not in spec and 'openapi' not in spec:
            print("  警告: 响应不包含 'swagger' 或 'openapi' 字段")
            print("  这可能不是有效的 Swagger/OpenAPI 文档")
        
        return spec

    def validate(self):
        """验证下载的内容是否为有效的 Swagger/OpenAPI 文档"""
        if not self.spec:
            print("✗ 没有可验证的内容")
            return False

        version = self._detect_version()
        if version:
            print(f"✓ 检测到 {version}")
            self._print_spec_info()
            return True
        else:
            print("✗ 无效的 Swagger/OpenAPI 文档格式")
            print("  缺少 'swagger' 或 'openapi' 字段")
            return False

    def _detect_version(self):
        """检测 OpenAPI 版本"""
        if self.spec.get('swagger', '').startswith('2.'):
            return f"Swagger {self.spec['swagger']}"
        elif self.spec.get('openapi', '').startswith('3.'):
            return f"OpenAPI {self.spec['openapi']}"
        return None

    def _print_spec_info(self):
        """打印文档基本信息"""
        info = self.spec.get('info', {})
        
        print("-" * 50)
        print("文档信息:")
        
        title = info.get('title', 'Unknown')
        version = info.get('version', 'Unknown')
        print(f"  标题: {title}")
        print(f"  版本: {version}")
        
        description = info.get('description', '')
        if description:
            desc_preview = description[:100] + '...' if len(description) > 100 else description
            print(f"  描述: {desc_preview}")
        
        paths = self.spec.get('paths', {})
        print(f"  接口数量: {len(paths)}")

    def save(self):
        """保存到本地文件"""
        if not self.spec:
            print("✗ 没有可保存的内容")
            return False

        try:
            output_path = os.path.abspath(self.output)
            output_dir = os.path.dirname(output_path)
            
            if output_dir and not os.path.exists(output_dir):
                os.makedirs(output_dir)
                print(f"  创建目录: {output_dir}")

            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(self.spec, f, ensure_ascii=False, indent=2)

            file_size = os.path.getsize(output_path)
            print("-" * 50)
            print(f"✓ 文件已保存: {output_path}")
            print(f"  文件大小: {self._format_size(file_size)}")
            
            return True

        except Exception as e:
            print(f"✗ 保存失败: {str(e)}")
            return False

    def _format_size(self, size):
        """格式化文件大小"""
        for unit in ['B', 'KB', 'MB', 'GB']:
            if size < 1024:
                return f"{size:.2f} {unit}"
            size /= 1024
        return f"{size:.2f} TB"

    def _load_existing_spec(self):
        """加载现有的本地 spec 文件"""
        if not os.path.exists(self.output):
            return None
        
        try:
            with open(self.output, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"  警告: 读取现有文件失败: {str(e)}")
            return None

    def _get_endpoints_from_spec(self, spec):
        """从 spec 中提取所有 endpoints (path + method)"""
        endpoints = set()
        
        if not spec or 'paths' not in spec:
            return endpoints
        
        paths = spec.get('paths', {})
        for path, path_item in paths.items():
            if path_item is None:
                continue
            for method, _ in path_item.items():
                if method.lower() in ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace']:
                    endpoints.add((path, method.upper()))
        
        return endpoints

    def _merge_specs(self, existing_spec, new_spec):
        """合并两个 spec，保留现有 endpoints，只添加新的"""
        if not existing_spec:
            return new_spec
        
        merged = dict(existing_spec)
        
        if 'paths' in new_spec:
            if 'paths' not in merged:
                merged['paths'] = {}
            
            existing_endpoints = self._get_endpoints_from_spec(existing_spec)
            new_paths = new_spec.get('paths', {})
            
            added_count = 0
            skipped_count = 0
            
            for path, path_item in new_paths.items():
                if path_item is None:
                    continue
                
                if path not in merged['paths']:
                    merged['paths'][path] = {}
                
                for method, operation in path_item.items():
                    if method.lower() not in ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace']:
                        continue
                    
                    endpoint_key = (path, method.upper())
                    
                    if endpoint_key in existing_endpoints:
                        skipped_count += 1
                        continue
                    
                    merged['paths'][path][method] = operation
                    added_count += 1
            
            print(f"  增量更新结果:")
            print(f"    - 跳过已存在: {skipped_count} 个 endpoints")
            print(f"    - 添加新的: {added_count} 个 endpoints")
        
        if 'tags' in new_spec:
            existing_tags = {tag.get('name') for tag in merged.get('tags', [])}
            for tag in new_spec['tags']:
                tag_name = tag.get('name')
                if tag_name and tag_name not in existing_tags:
                    if 'tags' not in merged:
                        merged['tags'] = []
                    merged['tags'].append(tag)
        
        if 'components' in new_spec:
            if 'components' not in merged:
                merged['components'] = {}
            
            existing_components = merged.get('components', {})
            new_components = new_spec.get('components', {})
            
            for component_type, components in new_components.items():
                if component_type not in existing_components:
                    existing_components[component_type] = {}
                
                for name, schema in components.items():
                    if name not in existing_components[component_type]:
                        existing_components[component_type][name] = schema
        
        merged['info'] = new_spec.get('info', merged.get('info', {}))
        
        return merged

    def run(self):
        """执行完整的下载流程"""
        if self.incremental:
            self.existing_spec = self._load_existing_spec()
            if self.existing_spec:
                existing_count = len(self._get_endpoints_from_spec(self.existing_spec))
                print(f"检测到现有文件，将进行增量更新")
                print(f"  现有 endpoints 数量: {existing_count}")
                print("-" * 50)
        
        if not self.download():
            return False

        if not self.validate():
            return False

        if self.incremental and self.existing_spec:
            print("\n正在合并新旧文档...")
            self.spec = self._merge_specs(self.existing_spec, self.spec)

        return self.save()


def main():
    """主函数"""
    parser = argparse.ArgumentParser(
        description='Swagger/OpenAPI JSON 下载工具',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
示例:
  python swagger_downloader.py -u http://example.com/swagger.json
  python swagger_downloader.py -u http://example.com/v2/api-docs
  python swagger_downloader.py -u http://example.com/openapi.json -o my-api.json
  python swagger_downloader.py -u http://example.com/swagger.json --retry 3
  python swagger_downloader.py -u http://example.com/swagger.json --incremental
        '''
    )

    parser.add_argument(
        '-u', '--url',
        required=True,
        help='Swagger/OpenAPI JSON 的 URL 地址'
    )

    parser.add_argument(
        '-o', '--output',
        default=None,
        help='输出文件名 (默认: 从 URL 自动生成)'
    )

    parser.add_argument(
        '-t', '--timeout',
        type=int,
        default=30,
        help='请求超时时间(秒) (默认: 30)'
    )

    parser.add_argument(
        '-r', '--retry',
        type=int,
        default=0,
        help='失败重试次数 (默认: 0，不重试)'
    )

    parser.add_argument(
        '-i', '--incremental',
        action='store_true',
        default=False,
        help='增量更新模式: 不覆盖已有的 endpoints，只添加新的 (默认: 关闭)'
    )

    parser.add_argument(
        '-v', '--version',
        action='version',
        version='SwaggerDownloader 1.1.0'
    )

    args = parser.parse_args()

    downloader = SwaggerDownloader(
        url=args.url,
        output=args.output,
        timeout=args.timeout,
        max_retries=args.retry,
        incremental=args.incremental
    )

    success = downloader.run()

    print("-" * 50)
    if success:
        print("完成! 现在可以在浏览器中打开 index.html 查看文档")
        return 0
    else:
        print("失败!")
        return 1


if __name__ == '__main__':
    sys.exit(main())
