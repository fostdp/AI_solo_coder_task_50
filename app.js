class EnvironmentManager {
    constructor() {
        this.storageKey = 'api_doc_environments';
        this.currentEnvKey = 'api_doc_current_env';
        this.environments = this.loadEnvironments();
        this.currentEnvId = this.loadCurrentEnv();
    }

    loadEnvironments() {
        try {
            const data = localStorage.getItem(this.storageKey);
            if (data) {
                return JSON.parse(data);
            }
        } catch (e) {
            console.error('加载环境配置失败:', e);
        }
        return [];
    }

    loadCurrentEnv() {
        try {
            return localStorage.getItem(this.currentEnvKey) || null;
        } catch (e) {
            return null;
        }
    }

    saveEnvironments() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.environments));
        } catch (e) {
            console.error('保存环境配置失败:', e);
        }
    }

    setCurrentEnv(envId) {
        this.currentEnvId = envId;
        try {
            if (envId) {
                localStorage.setItem(this.currentEnvKey, envId);
            } else {
                localStorage.removeItem(this.currentEnvKey);
            }
        } catch (e) {
            console.error('保存当前环境失败:', e);
        }
    }

    getCurrentEnv() {
        if (!this.currentEnvId) return null;
        return this.environments.find(env => env.id === this.currentEnvId) || null;
    }

    getAllEnvironments() {
        return this.environments;
    }

    addEnvironment(env) {
        const id = 'env_' + Date.now();
        const newEnv = {
            id: id,
            name: env.name || '新环境',
            baseUrl: env.baseUrl || '',
            variables: env.variables || {}
        };
        this.environments.push(newEnv);
        this.saveEnvironments();
        return newEnv;
    }

    updateEnvironment(envId, updates) {
        const index = this.environments.findIndex(env => env.id === envId);
        if (index !== -1) {
            this.environments[index] = {
                ...this.environments[index],
                ...updates
            };
            this.saveEnvironments();
            return this.environments[index];
        }
        return null;
    }

    deleteEnvironment(envId) {
        const index = this.environments.findIndex(env => env.id === envId);
        if (index !== -1) {
            this.environments.splice(index, 1);
            if (this.currentEnvId === envId) {
                this.setCurrentEnv(null);
            }
            this.saveEnvironments();
            return true;
        }
        return false;
    }

    interpolateVariables(text) {
        if (!text || typeof text !== 'string') return text;
        
        const currentEnv = this.getCurrentEnv();
        if (!currentEnv) return text;

        let result = text;
        const variables = {
            ...currentEnv.variables,
            base_url: currentEnv.baseUrl
        };

        for (const key in variables) {
            const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g');
            result = result.replace(regex, variables[key] || '');
        }

        return result;
    }

    getAllVariables() {
        const currentEnv = this.getCurrentEnv();
        if (!currentEnv) return {};
        return {
            base_url: currentEnv.baseUrl,
            ...currentEnv.variables
        };
    }
}

class RequestSender {
    constructor() {
        this.pendingRequests = new Map();
    }

    async send(requestConfig, onProgress) {
        const { method, url, headers = {}, body, params = {} } = requestConfig;
        
        let fullUrl = url;
        const urlObj = new URL(fullUrl, window.location.origin);
        
        for (const key in params) {
            if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
                urlObj.searchParams.append(key, params[key]);
            }
        }
        fullUrl = urlObj.toString();

        const requestId = Date.now();
        const startTime = performance.now();

        const fetchOptions = {
            method: method.toUpperCase(),
            headers: {},
            credentials: 'include'
        };

        for (const key in headers) {
            if (headers[key]) {
                fetchOptions.headers[key] = headers[key];
            }
        }

        if (body && method.toUpperCase() !== 'GET' && method.toUpperCase() !== 'HEAD') {
            try {
                const contentType = fetchOptions.headers['Content-Type'] || fetchOptions.headers['content-type'];
                if (contentType && contentType.includes('application/json')) {
                    fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
                } else {
                    fetchOptions.body = body;
                }
            } catch (e) {
                fetchOptions.body = body;
            }
        }

        const result = {
            requestId: requestId,
            method: method,
            url: fullUrl,
            requestHeaders: fetchOptions.headers,
            requestBody: body,
            status: null,
            statusText: null,
            responseHeaders: {},
            responseBody: null,
            responseTime: null,
            error: null
        };

        try {
            const controller = new AbortController();
            fetchOptions.signal = controller.signal;
            this.pendingRequests.set(requestId, controller);

            const response = await fetch(fullUrl, fetchOptions);
            const endTime = performance.now();
            result.responseTime = Math.round(endTime - startTime);

            result.status = response.status;
            result.statusText = response.statusText;

            response.headers.forEach((value, key) => {
                result.responseHeaders[key] = value;
            });

            const contentType = response.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
                try {
                    result.responseBody = await response.json();
                } catch (e) {
                    result.responseBody = await response.text();
                }
            } else {
                result.responseBody = await response.text();
            }

            if (!response.ok) {
                result.error = `HTTP Error: ${response.status} ${response.statusText}`;
            }

        } catch (e) {
            result.error = e.message;
            result.responseTime = Math.round(performance.now() - startTime);
        } finally {
            this.pendingRequests.delete(requestId);
        }

        return result;
    }

    cancelRequest(requestId) {
        const controller = this.pendingRequests.get(requestId);
        if (controller) {
            controller.abort();
            this.pendingRequests.delete(requestId);
            return true;
        }
        return false;
    }
}

class HistoryManager {
    constructor() {
        this.storageKey = 'api_doc_test_history';
        this.maxItems = 50;
        this.history = this.loadHistory();
    }

    loadHistory() {
        try {
            const data = localStorage.getItem(this.storageKey);
            if (data) {
                return JSON.parse(data);
            }
        } catch (e) {
            console.error('加载测试历史失败:', e);
        }
        return [];
    }

    saveHistory() {
        try {
            while (this.history.length > this.maxItems) {
                this.history.shift();
            }
            localStorage.setItem(this.storageKey, JSON.stringify(this.history));
        } catch (e) {
            console.error('保存测试历史失败:', e);
        }
    }

    addHistoryItem(item) {
        const historyItem = {
            id: 'hist_' + Date.now(),
            timestamp: new Date().toISOString(),
            method: item.method,
            path: item.path,
            url: item.url,
            request: item.request,
            response: item.response,
            status: item.status,
            responseTime: item.responseTime
        };
        
        this.history.unshift(historyItem);
        this.saveHistory();
        return historyItem;
    }

    getHistory() {
        return this.history;
    }

    getHistoryItem(id) {
        return this.history.find(item => item.id === id);
    }

    deleteHistoryItem(id) {
        const index = this.history.findIndex(item => item.id === id);
        if (index !== -1) {
            this.history.splice(index, 1);
            this.saveHistory();
            return true;
        }
        return false;
    }

    clearHistory() {
        this.history = [];
        try {
            localStorage.removeItem(this.storageKey);
        } catch (e) {
            console.error('清除历史失败:', e);
        }
    }

    formatTimestamp(isoString) {
        const date = new Date(isoString);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) {
            return '刚刚';
        } else if (diff < 3600000) {
            return `${Math.floor(diff / 60000)} 分钟前`;
        } else if (date.toDateString() === now.toDateString()) {
            return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        } else {
            return date.toLocaleString('zh-CN', { 
                month: 'short', 
                day: 'numeric',
                hour: '2-digit', 
                minute: '2-digit'
            });
        }
    }
}

class OpenAPIParser {
    constructor() {
        this.spec = null;
        this.version = null;
        this.tags = [];
        this.endpoints = [];
    }

    parse(spec) {
        this.spec = spec;
        this.detectVersion();
        this.parseTags();
        this.parsePaths();
        return this;
    }

    detectVersion() {
        if (this.spec.swagger && this.spec.swagger.startsWith('2.')) {
            this.version = '2.0';
        } else if (this.spec.openapi && this.spec.openapi.startsWith('3.')) {
            this.version = '3.0';
        } else {
            throw new Error('不支持的 OpenAPI 版本');
        }
    }

    parseTags() {
        if (this.spec.tags && Array.isArray(this.spec.tags)) {
            this.tags = this.spec.tags.map(tag => ({
                name: tag.name,
                description: tag.description || ''
            }));
        }
        
        const tagNamesFromPaths = new Set();
        if (this.spec.paths) {
            for (const path in this.spec.paths) {
                const pathItem = this.spec.paths[path];
                for (const method in pathItem) {
                    if (this.isHttpMethod(method)) {
                        const operation = pathItem[method];
                        if (operation.tags) {
                            operation.tags.forEach(tag => tagNamesFromPaths.add(tag));
                        }
                    }
                }
            }
        }
        
        const existingTagNames = new Set(this.tags.map(t => t.name));
        tagNamesFromPaths.forEach(tagName => {
            if (!existingTagNames.has(tagName)) {
                this.tags.push({ name: tagName, description: '' });
            }
        });
    }

    parsePaths() {
        this.endpoints = [];
        
        if (!this.spec.paths) return;
        
        for (const path in this.spec.paths) {
            const pathItem = this.spec.paths[path];
            
            for (const method in pathItem) {
                if (this.isHttpMethod(method)) {
                    const operation = pathItem[method];
                    const endpoint = this.parseOperation(path, method, operation, pathItem);
                    this.endpoints.push(endpoint);
                }
            }
        }
    }

    isHttpMethod(method) {
        return ['get', 'post', 'put', 'delete', 'patch', 'head', 'options', 'trace'].includes(method.toLowerCase());
    }

    parseOperation(path, method, operation, pathItem) {
        const endpoint = {
            id: this.generateEndpointId(path, method),
            path: path,
            method: method.toUpperCase(),
            summary: operation.summary || '',
            description: operation.description || '',
            tags: operation.tags || [],
            parameters: [],
            requestBody: null,
            responses: [],
            deprecated: operation.deprecated || false
        };

        const allParameters = [
            ...(pathItem.parameters || []),
            ...(operation.parameters || [])
        ];

        for (const param of allParameters) {
            endpoint.parameters.push(this.parseParameter(param));
        }

        if (this.version === '3.0' && operation.requestBody) {
            endpoint.requestBody = this.parseRequestBody(operation.requestBody);
        }

        if (operation.responses) {
            for (const statusCode in operation.responses) {
                endpoint.responses.push(this.parseResponse(statusCode, operation.responses[statusCode]));
            }
        }

        return endpoint;
    }

    parseParameter(param) {
        let resolvedParam = param;
        if (param.$ref) {
            resolvedParam = this.resolveRef(param.$ref);
        }

        const schema = this.parseSchema(resolvedParam.schema || resolvedParam);

        return {
            name: resolvedParam.name,
            in: resolvedParam.in,
            description: resolvedParam.description || '',
            required: resolvedParam.required || false,
            type: schema.type,
            format: schema.format,
            default: resolvedParam.default,
            example: resolvedParam.example || schema.example,
            enum: schema.enum,
            schema: schema,
            properties: schema.properties,
            items: schema.items,
            requiredProps: schema.required
        };
    }

    parseRequestBody(requestBody) {
        let resolved = requestBody;
        if (requestBody.$ref) {
            resolved = this.resolveRef(requestBody.$ref);
        }

        const result = {
            description: resolved.description || '',
            required: resolved.required || false,
            content: []
        };

        if (resolved.content) {
            for (const mediaType in resolved.content) {
                const mediaTypeObj = resolved.content[mediaType];
                const schema = this.parseSchema(mediaTypeObj.schema);
                const example = mediaTypeObj.example || this.generateExampleFromSchema(schema);

                result.content.push({
                    mediaType: mediaType,
                    schema: schema,
                    example: example
                });
            }
        }

        return result;
    }

    parseResponse(statusCode, response) {
        let resolved = response;
        if (response.$ref) {
            resolved = this.resolveRef(response.$ref);
        }

        const result = {
            statusCode: statusCode,
            description: resolved.description || '',
            content: []
        };

        if (this.version === '3.0' && resolved.content) {
            for (const mediaType in resolved.content) {
                const mediaTypeObj = resolved.content[mediaType];
                const schema = this.parseSchema(mediaTypeObj.schema);
                const example = mediaTypeObj.example || this.generateExampleFromSchema(schema);

                result.content.push({
                    mediaType: mediaType,
                    schema: schema,
                    example: example
                });
            }
        } else if (this.version === '2.0') {
            const schema = this.parseSchema(resolved.schema);
            const example = resolved.example || this.generateExampleFromSchema(schema);

            if (schema || example) {
                result.content.push({
                    mediaType: 'application/json',
                    schema: schema,
                    example: example
                });
            }
        }

        return result;
    }

    parseSchema(schemaObj) {
        if (!schemaObj) return null;

        let schema = schemaObj;
        if (schema.$ref) {
            schema = this.resolveRef(schema.$ref);
        }

        const result = {
            type: schema.type || 'object',
            format: schema.format,
            description: schema.description || '',
            example: schema.example,
            default: schema.default,
            enum: schema.enum,
            required: schema.required || [],
            properties: {},
            items: null
        };

        if (schema.properties) {
            for (const propName in schema.properties) {
                let prop = schema.properties[propName];
                if (prop.$ref) {
                    prop = this.resolveRef(prop.$ref);
                }
                result.properties[propName] = this.parseSchema(prop);
            }
        }

        if (schema.items) {
            result.items = this.parseSchema(schema.items);
        }

        if (schema.allOf) {
            const combined = { properties: {}, required: [] };
            for (const part of schema.allOf) {
                const partSchema = this.parseSchema(part);
                if (partSchema.properties) {
                    Object.assign(combined.properties, partSchema.properties);
                }
                if (partSchema.required) {
                    combined.required = [...new Set([...combined.required, ...partSchema.required])];
                }
            }
            result.properties = combined.properties;
            result.required = combined.required;
        }

        return result;
    }

    resolveRef(ref) {
        if (!ref.startsWith('#/')) {
            console.warn('不支持的外部引用:', ref);
            return {};
        }

        const parts = ref.substring(2).split('/');
        let current = this.spec;

        for (const part of parts) {
            const decodedPart = decodeURIComponent(part.replace(/~1/g, '/').replace(/~0/g, '~'));
            if (current[decodedPart] !== undefined) {
                current = current[decodedPart];
            } else if (current[part] !== undefined) {
                current = current[part];
            } else {
                console.warn('引用未找到:', ref);
                return {};
            }
        }

        return current;
    }

    generateExampleFromSchema(schema) {
        if (!schema) return null;

        if (schema.example !== undefined) {
            return schema.example;
        }

        if (schema.enum && schema.enum.length > 0) {
            return schema.enum[0];
        }

        switch (schema.type) {
            case 'string':
                if (schema.format === 'date') return '2024-01-01';
                if (schema.format === 'date-time') return '2024-01-01T12:00:00Z';
                if (schema.format === 'email') return 'user@example.com';
                if (schema.format === 'uuid') return '123e4567-e89b-12d3-a456-426614174000';
                return 'string';
            case 'number':
            case 'integer':
                return schema.default || 0;
            case 'boolean':
                return schema.default || false;
            case 'array':
                if (schema.items) {
                    return [this.generateExampleFromSchema(schema.items)];
                }
                return [];
            case 'object':
                const obj = {};
                if (schema.properties) {
                    for (const propName in schema.properties) {
                        obj[propName] = this.generateExampleFromSchema(schema.properties[propName]);
                    }
                }
                return obj;
            default:
                return null;
        }
    }

    generateEndpointId(path, method) {
        const safePath = path.replace(/[^a-zA-Z0-9]/g, '-');
        return `${method.toLowerCase()}-${safePath}`.replace(/-+/g, '-').replace(/^-|-$/g, '');
    }

    getInfo() {
        if (!this.spec.info) return {};
        return {
            title: this.spec.info.title || 'API Documentation',
            description: this.spec.info.description || '',
            version: this.spec.info.version || '1.0.0',
            contact: this.spec.info.contact,
            license: this.spec.info.license
        };
    }

    getServers() {
        if (this.version === '3.0' && this.spec.servers) {
            return this.spec.servers.map(server => ({
                url: server.url,
                description: server.description || ''
            }));
        } else if (this.version === '2.0') {
            const scheme = (this.spec.schemes && this.spec.schemes[0]) || 'http';
            const host = this.spec.host || 'localhost';
            const basePath = this.spec.basePath || '/';
            return [{
                url: `${scheme}://${host}${basePath}`,
                description: '默认服务器'
            }];
        }
        return [];
    }

    getEndpointsByTag() {
        const result = {};
        
        for (const tag of this.tags) {
            result[tag.name] = {
                tag: tag,
                endpoints: []
            };
        }

        const defaultTag = 'default';
        if (!result[defaultTag]) {
            result[defaultTag] = {
                tag: { name: defaultTag, description: '' },
                endpoints: []
            };
        }

        for (const endpoint of this.endpoints) {
            if (endpoint.tags && endpoint.tags.length > 0) {
                for (const tag of endpoint.tags) {
                    if (result[tag]) {
                        result[tag].endpoints.push(endpoint);
                    } else {
                        if (!result[tag]) {
                            result[tag] = {
                                tag: { name: tag, description: '' },
                                endpoints: []
                            };
                        }
                        result[tag].endpoints.push(endpoint);
                    }
                }
            } else {
                result[defaultTag].endpoints.push(endpoint);
            }
        }

        for (const key in result) {
            if (result[key].endpoints.length === 0) {
                delete result[key];
            }
        }

        return result;
    }
}

class APIDocRenderer {
    constructor() {
        this.parser = null;
        this.currentTheme = 'light';
        this.envManager = new EnvironmentManager();
        this.requestSender = new RequestSender();
        this.historyManager = new HistoryManager();
        this.pendingRequest = null;
        this.initEventListeners();
    }

    initEventListeners() {
        const fileInput = document.getElementById('file-input');
        const pasteBtn = document.getElementById('paste-btn');
        const dropZone = document.getElementById('drop-zone');
        const backBtn = document.getElementById('back-btn');
        const toggleTheme = document.getElementById('toggle-theme');
        const searchInput = document.getElementById('search-input');
        const envSelect = document.getElementById('env-select');
        const envSettingsBtn = document.getElementById('env-settings-btn');
        const historyBtn = document.getElementById('history-btn');
        const closeHistoryBtn = document.getElementById('close-history-btn');
        const clearHistoryBtn = document.getElementById('clear-history-btn');
        const addEnvBtn = document.getElementById('add-env-btn');

        if (fileInput) {
            fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        }

        if (pasteBtn) {
            pasteBtn.addEventListener('click', () => this.handlePasteContent());
        }

        if (dropZone) {
            dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                dropZone.classList.add('dragover');
            });

            dropZone.addEventListener('dragleave', () => {
                dropZone.classList.remove('dragover');
            });

            dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                dropZone.classList.remove('dragover');
                this.handleFileDrop(e);
            });
        }

        if (backBtn) {
            backBtn.addEventListener('click', () => this.showUploadView());
        }

        if (toggleTheme) {
            toggleTheme.addEventListener('click', () => this.toggleTheme());
        }

        if (searchInput) {
            searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        }

        if (envSelect) {
            envSelect.addEventListener('change', (e) => {
                this.envManager.setCurrentEnv(e.target.value || null);
                this.updateCurrentEnvInfo();
            });
        }

        if (envSettingsBtn) {
            envSettingsBtn.addEventListener('click', () => this.openEnvModal());
        }

        if (historyBtn) {
            historyBtn.addEventListener('click', () => this.toggleHistoryPanel());
        }

        if (closeHistoryBtn) {
            closeHistoryBtn.addEventListener('click', () => this.closeHistoryPanel());
        }

        if (clearHistoryBtn) {
            clearHistoryBtn.addEventListener('click', () => {
                if (confirm('确定要清空所有测试历史吗？')) {
                    this.historyManager.clearHistory();
                    this.renderHistoryList();
                    this.updateHistoryCount();
                }
            });
        }

        if (addEnvBtn) {
            addEnvBtn.addEventListener('click', () => this.addNewEnvironment());
        }
    }

    async handleFileSelect(e) {
        const file = e.target.files[0];
        if (!file) return;
        await this.loadFile(file);
    }

    async handleFileDrop(e) {
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            await this.loadFile(files[0]);
        }
    }

    handlePasteContent() {
        const textarea = document.getElementById('json-paste');
        const content = textarea.value.trim();
        
        if (!content) {
            alert('请先粘贴 JSON 内容');
            return;
        }

        try {
            const json = JSON.parse(content);
            this.loadJSON(json);
        } catch (e) {
            alert('JSON 解析错误: ' + e.message);
        }
    }

    async loadFile(file) {
        try {
            const text = await file.text();
            const json = JSON.parse(text);
            this.loadJSON(json);
        } catch (e) {
            alert('文件加载失败: ' + e.message);
        }
    }

    loadJSON(json) {
        try {
            this.parser = new OpenAPIParser();
            this.parser.parse(json);
            this.render();
            this.showDocView();
        } catch (e) {
            alert('解析 OpenAPI 文档失败: ' + e.message);
        }
    }

    showUploadView() {
        document.getElementById('upload-container').classList.remove('hidden');
        document.getElementById('doc-container').classList.add('hidden');
    }

    showDocView() {
        document.getElementById('upload-container').classList.add('hidden');
        document.getElementById('doc-container').classList.remove('hidden');
    }

    toggleTheme() {
        this.currentTheme = this.currentTheme === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', this.currentTheme);
        document.getElementById('toggle-theme').textContent = this.currentTheme === 'light' ? '🌙' : '☀️';
    }

    render() {
        this.renderHeader();
        this.renderOverview();
        this.renderNavigation();
        this.renderEndpoints();
        this.renderEnvironmentSelector();
        this.updateCurrentEnvInfo();
        this.updateHistoryCount();
        this.renderHistoryList();
    }

    renderHeader() {
        const info = this.parser.getInfo();
        document.getElementById('api-title').textContent = info.title || 'API 文档';
        document.getElementById('api-version').textContent = 'v' + info.version || 'v1.0.0';
    }

    renderOverview() {
        const info = this.parser.getInfo();
        const servers = this.parser.getServers();

        let infoHtml = `
            <div class="info-row">
                <span class="info-label">标题</span>
                <span class="info-value">${this.escapeHtml(info.title)}</span>
            </div>
        `;

        if (info.description) {
            infoHtml += `
                <div class="info-row">
                    <span class="info-label">描述</span>
                    <span class="info-value">${this.formatDescription(info.description)}</span>
                </div>
            `;
        }

        if (info.version) {
            infoHtml += `
                <div class="info-row">
                    <span class="info-label">版本</span>
                    <span class="info-value">${this.escapeHtml(info.version)}</span>
                </div>
            `;
        }

        document.getElementById('overview-info').innerHTML = infoHtml;

        let serversHtml = '';
        if (servers.length > 0) {
            serversHtml = servers.map(server => `
                <div class="server-url">${this.escapeHtml(server.url)}</div>
                ${server.description ? `<div class="info-value" style="margin-top: 4px;">${this.escapeHtml(server.description)}</div>` : ''}
            `).join('');
        } else {
            serversHtml = '<span class="info-value">未配置服务器</span>';
        }

        document.getElementById('overview-servers').innerHTML = serversHtml;
    }

    renderEnvironmentSelector() {
        const envSelect = document.getElementById('env-select');
        const envs = this.envManager.getAllEnvironments();
        const currentEnvId = this.envManager.currentEnvId;

        let html = '<option value="">选择环境</option>';
        
        for (const env of envs) {
            html += `<option value="${this.escapeHtml(env.id)}" ${env.id === currentEnvId ? 'selected' : ''}>
                ${this.escapeHtml(env.name)}
            </option>`;
        }

        envSelect.innerHTML = html;
    }

    updateCurrentEnvInfo() {
        const currentEnv = this.envManager.getCurrentEnv();
        const nameEl = document.getElementById('current-env-name');
        const baseUrlEl = document.getElementById('current-env-baseurl');

        if (currentEnv) {
            nameEl.textContent = currentEnv.name;
            baseUrlEl.textContent = currentEnv.baseUrl || '-';
        } else {
            nameEl.textContent = '未选择';
            baseUrlEl.textContent = '-';
        }
    }

    renderNavigation() {
        const endpointsByTag = this.parser.getEndpointsByTag();
        const navTree = document.getElementById('nav-tree');
        
        let html = '';
        
        for (const tagName in endpointsByTag) {
            const group = endpointsByTag[tagName];
            const groupId = `nav-group-${this.escapeHtml(tagName)}`;
            
            html += `
                <div class="nav-group expanded" data-tag="${this.escapeHtml(tagName)}">
                    <div class="nav-group-header" onclick="apiDocRenderer.toggleNavGroup('${groupId}')">
                        <span class="expand-icon">▶</span>
                        <span>${this.escapeHtml(group.tag.name)}</span>
                        <span class="nav-group-count">${group.endpoints.length}</span>
                    </div>
                    <div class="nav-group-items" id="${groupId}">
            `;
            
            for (const endpoint of group.endpoints) {
                html += `
                    <a class="nav-item" href="#${endpoint.id}" onclick="apiDocRenderer.scrollToEndpoint('${endpoint.id}')">
                        <span class="method-badge method-${endpoint.method.toLowerCase()}">${endpoint.method}</span>
                        <span>${this.escapeHtml(endpoint.path)}</span>
                    </a>
                `;
            }
            
            html += `
                    </div>
                </div>
            `;
        }
        
        navTree.innerHTML = html;
    }

    toggleNavGroup(groupId) {
        const group = document.getElementById(groupId).parentElement;
        group.classList.toggle('expanded');
    }

    scrollToEndpoint(endpointId) {
        const element = document.getElementById(endpointId);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
            
            document.querySelectorAll('.nav-item').forEach(item => {
                item.classList.remove('active');
            });
            document.querySelector(`.nav-item[href="#${endpointId}"]`)?.classList.add('active');
        }
        return false;
    }

    renderEndpoints() {
        const container = document.getElementById('endpoints-container');
        const endpointsByTag = this.parser.getEndpointsByTag();
        
        let html = '';
        
        for (const tagName in endpointsByTag) {
            const group = endpointsByTag[tagName];
            
            for (const endpoint of group.endpoints) {
                html += this.renderEndpointCard(endpoint);
            }
        }
        
        container.innerHTML = html;
        this.initEndpointTabs();
        this.initCopyButtons();
    }

    renderEndpointCard(endpoint) {
        const cardId = `card-${endpoint.id}`;
        
        let html = `
            <div class="endpoint-card" id="${endpoint.id}" data-endpoint-id="${endpoint.id}">
                <div class="endpoint-header">
                    <span class="method-badge method-${endpoint.method.toLowerCase()} endpoint-method">${endpoint.method}</span>
                    <span class="endpoint-path">${this.escapeHtml(endpoint.path)}</span>
                    ${endpoint.summary ? `<span class="endpoint-summary">${this.escapeHtml(endpoint.summary)}</span>` : ''}
                </div>
                <div class="endpoint-body">
                    <div class="endpoint-tabs">
                        <button class="endpoint-tab active" data-tab="docs" onclick="apiDocRenderer.switchEndpointTab('${cardId}', 'docs')">文档</button>
                        <button class="endpoint-tab" data-tab="test" onclick="apiDocRenderer.switchEndpointTab('${cardId}', 'test')">测试</button>
                    </div>
                    
                    <div class="endpoint-tab-content active" data-tab-content="docs" id="${cardId}-docs">
        `;

        if (endpoint.description) {
            html += `
                <div class="endpoint-section">
                    <div class="endpoint-description">${this.formatDescription(endpoint.description)}</div>
                </div>
            `;
        }

        if (endpoint.parameters && endpoint.parameters.length > 0) {
            html += this.renderParametersSection(endpoint.parameters);
        }

        if (endpoint.requestBody) {
            html += this.renderRequestBodySection(endpoint.requestBody);
        }

        if (endpoint.responses && endpoint.responses.length > 0) {
            html += this.renderResponsesSection(endpoint.responses);
        }

        html += `
                    </div>
                    
                    <div class="endpoint-tab-content" data-tab-content="test" id="${cardId}-test">
                        ${this.renderTestPanel(endpoint)}
                    </div>
                </div>
            </div>
        `;

        return html;
    }

    renderTestPanel(endpoint) {
        const endpointId = endpoint.id;
        
        let html = `
            <div class="test-form" data-endpoint-id="${endpointId}">
        `;

        const pathParams = endpoint.parameters.filter(p => p.in === 'path');
        const queryParams = endpoint.parameters.filter(p => p.in === 'query');
        const headerParams = endpoint.parameters.filter(p => p.in === 'header');

        if (pathParams.length > 0) {
            html += this.renderParamSection('路径参数', 'path', pathParams, endpointId);
        }

        if (queryParams.length > 0) {
            html += this.renderParamSection('查询参数', 'query', queryParams, endpointId);
        }

        html += this.renderParamSection('请求头', 'headers', headerParams, endpointId, true);

        if (endpoint.requestBody) {
            html += this.renderRequestBodyTestSection(endpoint.requestBody, endpointId);
        }

        html += `
                <div class="test-actions">
                    <button class="btn btn-primary send-btn" onclick="apiDocRenderer.sendRequest('${endpointId}')">
                        发送请求
                    </button>
                    <span class="test-status" id="${endpointId}-status"></span>
                </div>
                
                <div class="response-view" id="${endpointId}-response">
                </div>
            </div>
        `;

        return html;
    }

    renderParamSection(title, type, params, endpointId, allowAdd = false) {
        const sectionId = `${endpointId}-${type}`;
        
        let html = `
            <div class="test-section" id="${sectionId}">
                <div class="test-section-header" onclick="apiDocRenderer.toggleTestSection('${sectionId}')">
                    <span>${title}</span>
                    <span class="expand-icon">▼</span>
                </div>
                <div class="test-section-body">
                    <div class="param-rows" data-param-type="${type}">
        `;

        for (const param of params) {
            const value = param.default !== undefined ? param.default : 
                          param.example !== undefined ? param.example : '';
            html += this.renderParamRow(type, param, value);
        }

        if (allowAdd) {
            html += `
                    </div>
                    <button class="btn btn-secondary add-param-btn" onclick="apiDocRenderer.addParamRow('${sectionId}', '${type}')">
                        ➕ 添加参数
                    </button>
            `;
        } else {
            html += `</div>`;
        }

        html += `
                </div>
            </div>
        `;

        return html;
    }

    renderParamRow(type, param, value = '') {
        let html = `
            <div class="param-row" data-param-name="${this.escapeHtml(param.name || '')}">
        `;

        if (type === 'path' || type === 'query') {
            html += `
                <input type="text" class="param-key" placeholder="参数名" value="${this.escapeHtml(param.name || '')}" ${param.name ? 'readonly' : ''}>
                <input type="text" class="param-value" placeholder="值" value="${this.escapeHtml(String(value))}">
                <span class="param-desc" style="flex: 1; min-width: 0; padding: 8px 0;">
                    ${this.escapeHtml(param.description || '')}
                </span>
            `;
        } else if (type === 'headers') {
            html += `
                <input type="text" class="param-key" placeholder="Header 名" value="${this.escapeHtml(param.name || '')}">
                <input type="text" class="param-value" placeholder="值" value="${this.escapeHtml(String(value))}">
                <button class="btn btn-secondary btn-sm variable-delete-btn" onclick="apiDocRenderer.removeParamRow(this)">✕</button>
            `;
        }

        html += `</div>`;
        return html;
    }

    renderRequestBodyTestSection(requestBody, endpointId) {
        const sectionId = `${endpointId}-body`;
        let example = '';
        let contentType = 'application/json';

        if (requestBody.content && requestBody.content.length > 0) {
            const content = requestBody.content[0];
            contentType = content.mediaType;
            if (content.example) {
                example = typeof content.example === 'object' 
                    ? JSON.stringify(content.example, null, 2) 
                    : content.example;
            }
        }

        let html = `
            <div class="test-section" id="${sectionId}">
                <div class="test-section-header" onclick="apiDocRenderer.toggleTestSection('${sectionId}')">
                    <span>请求体</span>
                    <span class="expand-icon">▼</span>
                </div>
                <div class="test-section-body">
                    <div class="form-group">
                        <label>Content-Type</label>
                        <select class="content-type-select" data-endpoint-id="${endpointId}">
                            <option value="application/json" ${contentType === 'application/json' ? 'selected' : ''}>application/json</option>
                            <option value="application/x-www-form-urlencoded" ${contentType === 'application/x-www-form-urlencoded' ? 'selected' : ''}>x-www-form-urlencoded</option>
                            <option value="multipart/form-data" ${contentType === 'multipart/form-data' ? 'selected' : ''}>multipart/form-data</option>
                            <option value="text/plain" ${contentType === 'text/plain' ? 'selected' : ''}>text/plain</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>请求体内容</label>
                        <textarea class="request-body-editor" placeholder="输入请求体 JSON...">${this.escapeHtml(example)}</textarea>
                        <div class="var-hint">
                            支持变量插值，例如: <code>{{token}}</code>、<code>{{base_url}}</code>
                        </div>
                    </div>
                </div>
            </div>
        `;

        return html;
    }

    toggleTestSection(sectionId) {
        const section = document.getElementById(sectionId);
        if (section) {
            section.classList.toggle('collapsed');
            const icon = section.querySelector('.expand-icon');
            if (icon) {
                icon.textContent = section.classList.contains('collapsed') ? '▶' : '▼';
            }
        }
    }

    switchEndpointTab(cardId, tab) {
        const card = document.getElementById(cardId.replace('card-', ''));
        if (!card) return;

        card.querySelectorAll('.endpoint-tab').forEach(t => t.classList.remove('active'));
        card.querySelector(`[data-tab="${tab}"]`).classList.add('active');

        card.querySelectorAll('.endpoint-tab-content').forEach(c => c.classList.remove('active'));
        card.querySelector(`[data-tab-content="${tab}"]`).classList.add('active');
    }

    initEndpointTabs() {
        document.querySelectorAll('.endpoint-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const card = tab.closest('.endpoint-card');
                if (card) {
                    const cardId = 'card-' + card.dataset.endpointId;
                    const tabName = tab.dataset.tab;
                    this.switchEndpointTab(cardId, tabName);
                }
            });
        });
    }

    renderParametersSection(parameters) {
        const grouped = {
            path: [],
            query: [],
            header: [],
            cookie: []
        };

        for (const param of parameters) {
            if (grouped[param.in]) {
                grouped[param.in].push(param);
            }
        }

        let html = '';

        for (const inType in grouped) {
            const params = grouped[inType];
            if (params.length === 0) continue;

            const titles = {
                path: '路径参数',
                query: '查询参数',
                header: '请求头',
                cookie: 'Cookie 参数'
            };

            html += `
                <div class="endpoint-section">
                    <h3>${titles[inType]}</h3>
                    <table class="params-table">
                        <thead>
                            <tr>
                                <th>参数名</th>
                                <th>类型</th>
                                <th>必填</th>
                                <th>描述</th>
                            </tr>
                        </thead>
                        <tbody>
            `;

            let rowId = 0;
            for (const param of params) {
                html += this.renderParamRow(param, '', rowId++);
            }

            html += `
                        </tbody>
                    </table>
                </div>
            `;
        }

        return html;
    }

    renderParamRow(param, parentPath, rowId) {
        const hasNested = (param.properties && Object.keys(param.properties).length > 0) ||
                          (param.items && param.items.properties && Object.keys(param.items.properties).length > 0);
        
        const fullPath = parentPath ? `${parentPath}.${param.name}` : param.name;
        const indentLevel = parentPath ? parentPath.split('.').length : 0;
        const rowIdStr = `param-row-${rowId}`;

        let html = '';
        
        const paramType = param.type || 'any';
        let displayType = paramType;
        if (paramType === 'array' && param.items) {
            displayType = `array[${param.items.type || 'object'}]`;
        }

        const isRequired = param.required;
        const isPropRequired = param.requiredProps && param.requiredProps.includes(param.name);
        const showRequired = isRequired || isPropRequired;

        html += `
            <tr class="param-row" data-path="${this.escapeHtml(fullPath)}">
                <td style="padding-left: ${indentLevel * 20 + 16}px;">
                    ${hasNested ? `
                        <span class="param-expand-icon" onclick="apiDocRenderer.toggleParamRow('${rowIdStr}')">▶</span>
                    ` : '<span class="param-expand-icon placeholder"></span>'}
                    <span class="param-name">${this.escapeHtml(param.name)}</span>
                </td>
                <td><span class="param-type">${this.escapeHtml(displayType)}</span></td>
                <td>${showRequired ? '<span style="color: var(--danger-color);">是</span>' : '否'}</td>
                <td class="param-desc">
                    ${this.escapeHtml(param.description || '')}
                    ${param.enum ? `<br><small>可选值: ${param.enum.map(e => `'${this.escapeHtml(e)}'`).join(', ')}</small>` : ''}
                    ${param.default !== undefined ? `<br><small>默认: ${this.escapeHtml(String(param.default))}</small>` : ''}
                </td>
            </tr>
        `;

        if (hasNested) {
            html += `<tbody id="${rowIdStr}" class="nested-params hidden">`;
            
            if (param.properties) {
                for (const propName in param.properties) {
                    const prop = param.properties[propName];
                    const nestedParam = {
                        ...prop,
                        name: propName,
                        requiredProps: param.requiredProps || []
                    };
                    html += this.renderParamRow(nestedParam, fullPath, `${rowId}-${propName}`);
                }
            }
            
            if (param.items && param.items.properties) {
                for (const propName in param.items.properties) {
                    const prop = param.items.properties[propName];
                    const nestedParam = {
                        ...prop,
                        name: propName,
                        requiredProps: param.items.required || []
                    };
                    html += this.renderParamRow(nestedParam, `${fullPath}[]`, `${rowId}-item-${propName}`);
                }
            }
            
            html += `</tbody>`;
        }

        return html;
    }

    toggleParamRow(rowId) {
        const tbody = document.getElementById(rowId);
        if (tbody) {
            tbody.classList.toggle('hidden');
            const icon = document.querySelector(`[onclick="apiDocRenderer.toggleParamRow('${rowId}')"]`);
            if (icon) {
                icon.textContent = tbody.classList.contains('hidden') ? '▶' : '▼';
            }
        }
    }

    highlightJSON(json) {
        if (typeof json === 'object') {
            json = JSON.stringify(json, null, 2);
        }
        
        let result = '';
        let inString = false;
        let inEscape = false;
        let currentString = '';
        
        const tokens = [];
        let currentToken = '';
        let i = 0;
        
        while (i < json.length) {
            const char = json[i];
            
            if (inString) {
                if (inEscape) {
                    currentString += char;
                    inEscape = false;
                } else if (char === '\\') {
                    currentString += char;
                    inEscape = true;
                } else if (char === '"') {
                    currentString += char;
                    tokens.push({ type: 'string', value: currentString });
                    currentString = '';
                    inString = false;
                } else {
                    currentString += char;
                }
            } else {
                if (char === '"') {
                    if (currentToken) {
                        tokens.push({ type: 'token', value: currentToken });
                        currentToken = '';
                    }
                    currentString = char;
                    inString = true;
                } else if (char === ' ' || char === '\t' || char === '\n' || char === '\r') {
                    if (currentToken) {
                        tokens.push({ type: 'token', value: currentToken });
                        currentToken = '';
                    }
                    tokens.push({ type: 'whitespace', value: char });
                } else if (char === '{' || char === '}' || char === '[' || char === ']' || char === ':' || char === ',') {
                    if (currentToken) {
                        tokens.push({ type: 'token', value: currentToken });
                        currentToken = '';
                    }
                    tokens.push({ type: 'punctuation', value: char });
                } else {
                    currentToken += char;
                }
            }
            i++;
        }
        
        if (currentToken) {
            tokens.push({ type: 'token', value: currentToken });
        }
        
        let lastWasKey = false;
        
        for (const token of tokens) {
            if (token.type === 'string') {
                if (lastWasKey) {
                    result += `<span class="json-key">${token.value}</span>`;
                } else {
                    result += `<span class="json-string">${token.value}</span>`;
                }
                lastWasKey = false;
            } else if (token.type === 'punctuation') {
                result += `<span class="json-punct">${token.value}</span>`;
                if (token.value === ':') {
                    lastWasKey = true;
                } else if (token.value === ',') {
                    lastWasKey = false;
                }
            } else if (token.type === 'token') {
                const value = token.value;
                if (value === 'true' || value === 'false') {
                    result += `<span class="json-boolean">${value}</span>`;
                } else if (value === 'null') {
                    result += `<span class="json-null">${value}</span>`;
                } else if (!isNaN(Number(value)) && value !== '') {
                    result += `<span class="json-number">${value}</span>`;
                } else {
                    result += value;
                }
            } else {
                result += token.value;
            }
        }
        
        return result;
    }

    renderRequestBodySection(requestBody) {
        let html = `
            <div class="endpoint-section">
                <h3>请求体 ${requestBody.required ? '<span style="color: var(--danger-color);">(必填)</span>' : ''}</h3>
        `;

        if (requestBody.description) {
            html += `<div class="endpoint-description">${this.formatDescription(requestBody.description)}</div>`;
        }

        for (const content of requestBody.content) {
            const example = content.example;
            if (example !== null && example !== undefined) {
                const rawJson = typeof example === 'object' ? JSON.stringify(example, null, 2) : example;
                const highlightedJson = this.highlightJSON(example);
                
                html += `
                    <div class="code-block" style="margin-top: 12px;">
                        <div class="code-header">
                            <span class="code-language">${this.escapeHtml(content.mediaType)}</span>
                            <button class="btn btn-secondary code-copy-btn" onclick="apiDocRenderer.copyCode(this)">复制</button>
                        </div>
                        <div class="code-content" data-raw-code="${this.escapeHtml(rawJson)}">
                            <pre>${highlightedJson}</pre>
                        </div>
                    </div>
                `;
            }
        }

        html += `</div>`;
        return html;
    }

    renderResponsesSection(responses) {
        let html = `
            <div class="endpoint-section">
                <h3>响应</h3>
        `;

        if (responses.length === 1) {
            const response = responses[0];
            html += this.renderResponseContent(response);
        } else {
            html += `<div class="response-tabs">`;
            responses.forEach((response, index) => {
                const statusClass = this.getStatusCodeClass(response.statusCode);
                html += `
                    <button class="response-tab ${index === 0 ? 'active' : ''}" 
                            data-response-index="${index}"
                            onclick="apiDocRenderer.switchResponseTab(this)">
                        <span class="${statusClass}">${this.escapeHtml(response.statusCode)}</span>
                        ${response.description ? ` - ${this.escapeHtml(response.description.substring(0, 20))}` : ''}
                    </button>
                `;
            });
            html += `</div>`;

            responses.forEach((response, index) => {
                html += `<div class="response-content ${index === 0 ? 'active' : ''}">`;
                html += this.renderResponseContent(response);
                html += `</div>`;
            });
        }

        html += `</div>`;
        return html;
    }

    renderResponseContent(response) {
        let html = '';

        if (response.description) {
            html += `<div class="endpoint-description">${this.formatDescription(response.description)}</div>`;
        }

        for (const content of response.content) {
            const example = content.example;
            if (example !== null && example !== undefined) {
                const rawJson = typeof example === 'object' ? JSON.stringify(example, null, 2) : example;
                const highlightedJson = this.highlightJSON(example);
                
                html += `
                    <div class="code-block" style="margin-top: 12px;">
                        <div class="code-header">
                            <span class="code-language">${this.escapeHtml(content.mediaType)}</span>
                            <button class="btn btn-secondary code-copy-btn" onclick="apiDocRenderer.copyCode(this)">复制</button>
                        </div>
                        <div class="code-content" data-raw-code="${this.escapeHtml(rawJson)}">
                            <pre>${highlightedJson}</pre>
                        </div>
                    </div>
                `;
            }
        }

        return html;
    }

    getStatusCodeClass(statusCode) {
        const code = parseInt(statusCode);
        if (code >= 200 && code < 300) return 'status-2xx';
        if (code >= 300 && code < 400) return 'status-3xx';
        if (code >= 400 && code < 500) return 'status-4xx';
        return 'status-5xx';
    }

    initResponseTabs() {
        document.querySelectorAll('.response-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchResponseTab(tab));
        });
    }

    switchResponseTab(tab) {
        const container = tab.closest('.endpoint-section');
        const index = parseInt(tab.dataset.responseIndex);

        container.querySelectorAll('.response-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        container.querySelectorAll('.response-content').forEach((content, i) => {
            content.classList.toggle('active', i === index);
        });
    }

    initCopyButtons() {
        document.querySelectorAll('.code-copy-btn').forEach(btn => {
            btn.addEventListener('click', () => this.copyCode(btn));
        });
    }

    copyCode(btn) {
        const codeBlock = btn.closest('.code-block');
        const codeContent = codeBlock.querySelector('.code-content');
        let text = '';
        
        if (codeContent && codeContent.dataset.rawCode) {
            text = codeContent.dataset.rawCode;
        } else {
            const pre = codeBlock.querySelector('pre');
            text = pre ? pre.textContent : '';
        }

        navigator.clipboard.writeText(text).then(() => {
            const originalText = btn.textContent;
            btn.textContent = '已复制!';
            setTimeout(() => {
                btn.textContent = originalText;
            }, 2000);
        }).catch(err => {
            console.error('复制失败:', err);
            btn.textContent = '复制失败';
        });
    }

    handleSearch(query) {
        const searchTerm = query.toLowerCase().trim();
        const navGroups = document.querySelectorAll('.nav-group');

        navGroups.forEach(group => {
            const items = group.querySelectorAll('.nav-item');
            let hasVisibleItem = false;

            items.forEach(item => {
                const path = item.querySelector('span:last-child').textContent.toLowerCase();
                const method = item.querySelector('.method-badge').textContent.toLowerCase();
                
                if (!searchTerm || path.includes(searchTerm) || method.includes(searchTerm)) {
                    item.style.display = 'flex';
                    hasVisibleItem = true;
                } else {
                    item.style.display = 'none';
                }
            });

            if (!searchTerm || hasVisibleItem) {
                group.style.display = 'block';
                if (searchTerm && hasVisibleItem) {
                    group.classList.add('expanded');
                }
            } else {
                group.style.display = 'none';
            }
        });
    }

    escapeHtml(text) {
        if (text === null || text === undefined) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDescription(description) {
        if (!description) return '';
        return this.escapeHtml(description).replace(/\n/g, '<br>');
    }

    addParamRow(sectionId, type) {
        const section = document.getElementById(sectionId);
        if (!section) return;

        const paramRows = section.querySelector('.param-rows');
        if (!paramRows) return;

        const rowHtml = `
            <div class="param-row">
                <input type="text" class="param-key" placeholder="名称">
                <input type="text" class="param-value" placeholder="值">
                <button class="btn btn-secondary btn-sm variable-delete-btn" onclick="apiDocRenderer.removeParamRow(this)">✕</button>
            </div>
        `;

        paramRows.insertAdjacentHTML('beforeend', rowHtml);
    }

    removeParamRow(btn) {
        const row = btn.closest('.param-row');
        if (row) {
            row.remove();
        }
    }

    collectTestParams(endpointId) {
        const card = document.getElementById(endpointId);
        if (!card) return null;

        const endpoint = this.parser.endpoints.find(e => e.id === endpointId);
        if (!endpoint) return null;

        const params = {
            path: {},
            query: {},
            headers: {},
            body: null,
            contentType: 'application/json'
        };

        const pathRows = card.querySelectorAll('[data-param-type="path"] .param-row');
        pathRows.forEach(row => {
            const keyInput = row.querySelector('.param-key');
            const valueInput = row.querySelector('.param-value');
            if (keyInput && valueInput && keyInput.value) {
                params.path[keyInput.value] = this.envManager.interpolateVariables(valueInput.value);
            }
        });

        const queryRows = card.querySelectorAll('[data-param-type="query"] .param-row');
        queryRows.forEach(row => {
            const keyInput = row.querySelector('.param-key');
            const valueInput = row.querySelector('.param-value');
            if (keyInput && valueInput && keyInput.value) {
                params.query[keyInput.value] = this.envManager.interpolateVariables(valueInput.value);
            }
        });

        const headerRows = card.querySelectorAll('[data-param-type="headers"] .param-row');
        headerRows.forEach(row => {
            const keyInput = row.querySelector('.param-key');
            const valueInput = row.querySelector('.param-value');
            if (keyInput && valueInput && keyInput.value) {
                params.headers[keyInput.value] = this.envManager.interpolateVariables(valueInput.value);
            }
        });

        const bodyEditor = card.querySelector('.request-body-editor');
        const contentTypeSelect = card.querySelector('.content-type-select');
        
        if (contentTypeSelect) {
            params.contentType = contentTypeSelect.value;
        }

        if (bodyEditor && bodyEditor.value) {
            const interpolatedBody = this.envManager.interpolateVariables(bodyEditor.value);
            try {
                if (params.contentType === 'application/json') {
                    params.body = JSON.parse(interpolatedBody);
                } else {
                    params.body = interpolatedBody;
                }
            } catch (e) {
                params.body = interpolatedBody;
            }
        }

        return params;
    }

    buildUrl(endpoint, params) {
        let path = endpoint.path;
        
        for (const key in params.path) {
            const placeholder = `{${key}}`;
            if (path.includes(placeholder)) {
                path = path.replace(placeholder, encodeURIComponent(params.path[key]));
            }
        }

        const currentEnv = this.envManager.getCurrentEnv();
        let baseUrl = '';

        if (currentEnv && currentEnv.baseUrl) {
            baseUrl = currentEnv.baseUrl;
        } else {
            const servers = this.parser.getServers();
            if (servers.length > 0) {
                baseUrl = servers[0].url;
            }
        }

        if (!baseUrl) {
            baseUrl = window.location.origin;
        }

        try {
            const url = new URL(path, baseUrl);
            
            for (const key in params.query) {
                if (params.query[key] !== undefined && params.query[key] !== '') {
                    url.searchParams.append(key, params.query[key]);
                }
            }
            
            return url.toString();
        } catch (e) {
            return baseUrl + path;
        }
    }

    async sendRequest(endpointId) {
        const endpoint = this.parser.endpoints.find(e => e.id === endpointId);
        if (!endpoint) {
            alert('未找到接口配置');
            return;
        }

        const params = this.collectTestParams(endpointId);
        if (!params) return;

        const url = this.buildUrl(endpoint, params);
        
        const statusEl = document.getElementById(`${endpointId}-status`);
        const responseEl = document.getElementById(`${endpointId}-response`);
        const sendBtn = document.querySelector(`#${endpointId} .send-btn`);

        const originalText = sendBtn.textContent;
        sendBtn.innerHTML = '<span class="loading-spinner"></span>发送中...';
        sendBtn.disabled = true;
        statusEl.textContent = '';

        const headers = {
            'Content-Type': params.contentType,
            ...params.headers
        };

        const requestConfig = {
            method: endpoint.method,
            url: url,
            headers: headers,
            params: {},
            body: params.body
        };

        try {
            const result = await this.requestSender.send(requestConfig);
            
            this.renderResponse(endpointId, result);

            const historyItem = this.historyManager.addHistoryItem({
                method: endpoint.method,
                path: endpoint.path,
                url: url,
                request: requestConfig,
                response: result,
                status: result.status,
                responseTime: result.responseTime
            });

            this.updateHistoryCount();
            this.renderHistoryList();

        } catch (e) {
            statusEl.textContent = `错误: ${e.message}`;
            statusEl.style.color = 'var(--danger-color)';
        } finally {
            sendBtn.textContent = originalText;
            sendBtn.disabled = false;
        }
    }

    renderResponse(endpointId, result) {
        const responseEl = document.getElementById(`${endpointId}-response`);
        if (!responseEl) return;

        const isSuccess = result.status && result.status >= 200 && result.status < 300;
        const statusClass = isSuccess ? 'success' : 'error';
        const statusText = result.statusText || (isSuccess ? '成功' : '失败');

        let responseBodyHtml = '';
        if (result.responseBody !== null && result.responseBody !== undefined) {
            try {
                if (typeof result.responseBody === 'object') {
                    responseBodyHtml = this.highlightJSON(result.responseBody);
                } else {
                    responseBodyHtml = this.escapeHtml(result.responseBody);
                }
            } catch (e) {
                responseBodyHtml = this.escapeHtml(String(result.responseBody));
            }
        }

        let headersHtml = '';
        if (result.responseHeaders && Object.keys(result.responseHeaders).length > 0) {
            headersHtml = '<div class="response-headers">';
            for (const key in result.responseHeaders) {
                headersHtml += `
                    <div class="header-row">
                        <span class="header-name">${this.escapeHtml(key)}</span>
                        <span>${this.escapeHtml(result.responseHeaders[key])}</span>
                    </div>
                `;
            }
            headersHtml += '</div>';
        }

        const rawBody = typeof result.responseBody === 'object' 
            ? JSON.stringify(result.responseBody, null, 2) 
            : String(result.responseBody || '');

        responseEl.innerHTML = `
            <div class="response-header">
                <div class="response-info">
                    <span class="response-status ${statusClass}">
                        ${result.status ? `${result.status} ${statusText}` : statusText}
                    </span>
                    ${result.responseTime ? `<span class="response-time">${result.responseTime}ms</span>` : ''}
                </div>
                <div class="response-actions">
                    <button class="btn btn-secondary btn-sm" onclick="apiDocRenderer.saveAsExample('${endpointId}')">
                        💾 保存为示例
                    </button>
                </div>
            </div>
            
            <div class="response-tabs">
                <button class="response-tab active" onclick="apiDocRenderer.switchInnerTab(this, 'body')">响应体</button>
                <button class="response-tab" onclick="apiDocRenderer.switchInnerTab(this, 'headers')">响应头</button>
            </div>
            
            <div class="response-tab-content active" data-inner-tab="body">
                <div class="code-block">
                    <div class="code-header">
                        <span class="code-language">JSON</span>
                        <button class="btn btn-secondary code-copy-btn" onclick="apiDocRenderer.copyCode(this)">复制</button>
                    </div>
                    <div class="code-content" data-raw-code="${this.escapeHtml(rawBody)}">
                        <pre>${responseBodyHtml}</pre>
                    </div>
                </div>
            </div>
            
            <div class="response-tab-content" data-inner-tab="headers">
                ${headersHtml || '<div class="empty-state">无响应头</div>'}
            </div>
        `;

        this.initCopyButtons();
    }

    switchInnerTab(tab, tabName) {
        const container = tab.closest('.response-view');
        if (!container) return;

        container.querySelectorAll('.response-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        container.querySelectorAll('.response-tab-content').forEach(content => {
            const contentTab = content.dataset.innerTab;
            content.classList.toggle('active', contentTab === tabName);
        });
    }

    saveAsExample(endpointId) {
        const responseEl = document.getElementById(`${endpointId}-response`);
        const rawCodeEl = responseEl.querySelector('[data-raw-code]');
        if (!rawCodeEl) {
            alert('没有可保存的响应数据');
            return;
        }

        const rawCode = rawCodeEl.dataset.rawCode;
        try {
            const parsed = JSON.parse(rawCode);
            alert('响应数据已复制到剪贴板（可作为示例使用）\n\n格式: JSON');
            navigator.clipboard.writeText(JSON.stringify(parsed, null, 2));
        } catch (e) {
            alert('响应数据已复制到剪贴板');
            navigator.clipboard.writeText(rawCode);
        }
    }

    openEnvModal() {
        const modal = document.getElementById('env-modal');
        modal.classList.remove('hidden');
        this.renderEnvironmentList();
    }

    closeEnvModal() {
        const modal = document.getElementById('env-modal');
        modal.classList.add('hidden');
    }

    saveEnvSettings() {
        const envList = document.getElementById('env-list');
        const envForms = envList.querySelectorAll('.env-form');
        
        let hasChanges = false;
        const currentEnvs = this.envManager.getAllEnvironments();

        envForms.forEach((form, index) => {
            const envId = form.dataset.envId;
            const nameInput = form.querySelector('.env-name-input');
            const baseUrlInput = form.querySelector('.env-baseurl-input');
            const variablesContainer = form.querySelector('.variables-container');

            if (!nameInput || !baseUrlInput) return;

            const name = nameInput.value.trim();
            const baseUrl = baseUrlInput.value.trim();

            const variables = {};
            const varRows = variablesContainer.querySelectorAll('.variable-row');
            varRows.forEach(row => {
                const keyInput = row.querySelector('.var-key');
                const valueInput = row.querySelector('.var-value');
                if (keyInput && valueInput && keyInput.value.trim()) {
                    variables[keyInput.value.trim()] = valueInput.value;
                }
            });

            if (envId && envId !== '') {
                const existing = currentEnvs.find(e => e.id === envId);
                if (existing) {
                    if (existing.name !== name || existing.baseUrl !== baseUrl || 
                        JSON.stringify(existing.variables) !== JSON.stringify(variables)) {
                        this.envManager.updateEnvironment(envId, {
                            name: name,
                            baseUrl: baseUrl,
                            variables: variables
                        });
                        hasChanges = true;
                    }
                }
            } else if (name) {
                this.envManager.addEnvironment({
                    name: name,
                    baseUrl: baseUrl,
                    variables: variables
                });
                hasChanges = true;
            }
        });

        if (hasChanges) {
            this.renderEnvironmentSelector();
            this.updateCurrentEnvInfo();
            alert('环境设置已保存');
        }

        this.closeEnvModal();
    }

    renderEnvironmentList() {
        const envList = document.getElementById('env-list');
        const envs = this.envManager.getAllEnvironments();
        const currentEnvId = this.envManager.currentEnvId;

        let html = '';

        for (const env of envs) {
            const isSelected = env.id === currentEnvId;
            html += this.renderEnvForm(env, isSelected);
        }

        envList.innerHTML = html;

        envList.querySelectorAll('.env-form').forEach(form => {
            const addVarBtn = form.querySelector('.add-var-btn');
            if (addVarBtn) {
                addVarBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const variablesContainer = form.querySelector('.variables-container');
                    this.addVariableRow(variablesContainer);
                });
            }

            const deleteBtn = form.querySelector('.delete-env-btn');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    const envId = form.dataset.envId;
                    if (confirm('确定要删除这个环境吗？')) {
                        this.envManager.deleteEnvironment(envId);
                        form.remove();
                        this.renderEnvironmentSelector();
                        this.updateCurrentEnvInfo();
                    }
                });
            }

            const variablesContainer = form.querySelector('.variables-container');
            if (variablesContainer) {
                variablesContainer.addEventListener('click', (e) => {
                    if (e.target.classList.contains('variable-delete-btn') || 
                        e.target.closest('.variable-delete-btn')) {
                        const row = e.target.closest('.variable-row');
                        if (row) row.remove();
                    }
                });
            }
        });
    }

    renderEnvForm(env, isSelected = false) {
        let variablesHtml = '';
        
        if (env.variables && Object.keys(env.variables).length > 0) {
            for (const key in env.variables) {
                variablesHtml += this.renderVariableRow(key, env.variables[key]);
            }
        }

        return `
            <div class="env-form ${isSelected ? 'selected' : ''}" data-env-id="${this.escapeHtml(env.id)}">
                <div class="env-form-header">
                    <span class="env-form-title">${this.escapeHtml(env.name) || '新环境'}</span>
                    <button type="button" class="btn btn-secondary btn-sm delete-env-btn">删除</button>
                </div>
                <div class="form-group">
                    <label>环境名称</label>
                    <input type="text" class="env-name-input" value="${this.escapeHtml(env.name || '')}" placeholder="例如：开发环境">
                </div>
                <div class="form-group">
                    <label>Base URL</label>
                    <input type="text" class="env-baseurl-input" value="${this.escapeHtml(env.baseUrl || '')}" placeholder="例如：https://api.example.com">
                </div>
                <div class="form-group">
                    <label>变量列表</label>
                    <div class="variables-container">
                        ${variablesHtml}
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm add-var-btn" style="margin-top: 8px;">
                        ➕ 添加变量
                    </button>
                </div>
            </div>
        `;
    }

    renderVariableRow(key = '', value = '') {
        return `
            <div class="variable-row">
                <input type="text" class="var-key" placeholder="变量名" value="${this.escapeHtml(key)}">
                <input type="text" class="var-value" placeholder="值" value="${this.escapeHtml(value)}">
                <button type="button" class="btn btn-secondary btn-sm variable-delete-btn">✕</button>
            </div>
        `;
    }

    addVariableRow(container) {
        const rowHtml = this.renderVariableRow();
        container.insertAdjacentHTML('beforeend', rowHtml);
    }

    addNewEnvironment() {
        const envList = document.getElementById('env-list');
        const newEnvForm = `
            <div class="env-form" data-env-id="">
                <div class="env-form-header">
                    <span class="env-form-title">新环境</span>
                </div>
                <div class="form-group">
                    <label>环境名称</label>
                    <input type="text" class="env-name-input" placeholder="例如：开发环境">
                </div>
                <div class="form-group">
                    <label>Base URL</label>
                    <input type="text" class="env-baseurl-input" placeholder="例如：https://api.example.com">
                </div>
                <div class="form-group">
                    <label>变量列表</label>
                    <div class="variables-container"></div>
                    <button type="button" class="btn btn-secondary btn-sm add-var-btn" style="margin-top: 8px;">
                        ➕ 添加变量
                    </button>
                </div>
            </div>
        `;
        
        envList.insertAdjacentHTML('beforeend', newEnvForm);
        
        const newForm = envList.lastElementChild;
        const addVarBtn = newForm.querySelector('.add-var-btn');
        if (addVarBtn) {
            addVarBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const variablesContainer = newForm.querySelector('.variables-container');
                this.addVariableRow(variablesContainer);
            });
        }

        const nameInput = newForm.querySelector('.env-name-input');
        if (nameInput) {
            nameInput.focus();
        }
    }

    toggleHistoryPanel() {
        const panel = document.getElementById('history-panel');
        if (panel.classList.contains('hidden')) {
            panel.classList.remove('hidden');
            this.renderHistoryList();
        } else {
            this.closeHistoryPanel();
        }
    }

    closeHistoryPanel() {
        const panel = document.getElementById('history-panel');
        panel.classList.add('hidden');
    }

    renderHistoryList() {
        const historyList = document.getElementById('history-list');
        const history = this.historyManager.getHistory();

        if (history.length === 0) {
            historyList.innerHTML = `
                <div class="empty-state">
                    <p>暂无测试历史</p>
                    <small>发送请求后，历史记录将显示在这里</small>
                </div>
            `;
            return;
        }

        let html = '';
        for (const item of history) {
            const isSuccess = item.status && item.status >= 200 && item.status < 300;
            const statusClass = isSuccess ? 'success' : 'error';
            const methodColor = `method-${item.method.toLowerCase()}`;
            const timeAgo = this.historyManager.formatTimestamp(item.timestamp);

            html += `
                <div class="history-item" data-history-id="${this.escapeHtml(item.id)}">
                    <div class="history-item-header">
                        <span class="method-badge ${methodColor}">${item.method}</span>
                        <span class="history-path">${this.escapeHtml(item.path)}</span>
                        <span class="history-time">${timeAgo}</span>
                    </div>
                    <div class="history-item-meta">
                        <span class="history-status ${statusClass}">${item.status || 'N/A'}</span>
                        ${item.responseTime ? `<span class="history-duration">${item.responseTime}ms</span>` : ''}
                    </div>
                    <div class="history-item-actions">
                        <button class="btn btn-secondary btn-sm" onclick="apiDocRenderer.replayHistory('${this.escapeHtml(item.id)}')">
                            🔄 重发
                        </button>
                        <button class="btn btn-secondary btn-sm" onclick="apiDocRenderer.deleteHistoryItem('${this.escapeHtml(item.id)}')">
                            删除
                        </button>
                    </div>
                </div>
            `;
        }

        historyList.innerHTML = html;
    }

    updateHistoryCount() {
        const countEl = document.getElementById('history-count');
        const history = this.historyManager.getHistory();
        countEl.textContent = history.length;
    }

    deleteHistoryItem(historyId) {
        if (confirm('确定要删除这条历史记录吗？')) {
            this.historyManager.deleteHistoryItem(historyId);
            this.updateHistoryCount();
            this.renderHistoryList();
        }
    }

    replayHistory(historyId) {
        const item = this.historyManager.getHistoryItem(historyId);
        if (!item) {
            alert('历史记录不存在');
            return;
        }

        const endpoint = this.parser.endpoints.find(e => 
            e.method.toUpperCase() === item.method.toUpperCase() && 
            e.path === item.path
        );

        if (!endpoint) {
            alert(`未找到对应的接口: ${item.method} ${item.path}`);
            return;
        }

        this.scrollToEndpoint(endpoint.id);
        
        setTimeout(() => {
            const card = document.getElementById(endpoint.id);
            if (!card) return;

            const testTab = card.querySelector('[data-tab="test"]');
            if (testTab) {
                this.switchEndpointTab(`card-${endpoint.id}`, 'test');
            }

            if (item.request) {
                const params = item.request.params || {};
                const headers = item.request.headers || {};
                const body = item.request.body;

                const pathRows = card.querySelectorAll('[data-param-type="path"] .param-row');
                for (const row of pathRows) {
                    const keyInput = row.querySelector('.param-key');
                    const valueInput = row.querySelector('.param-value');
                    if (keyInput && valueInput && params[keyInput.value] !== undefined) {
                        valueInput.value = params[keyInput.value];
                    }
                }

                const queryRows = card.querySelectorAll('[data-param-type="query"] .param-row');
                for (const row of queryRows) {
                    const keyInput = row.querySelector('.param-key');
                    const valueInput = row.querySelector('.param-value');
                    if (keyInput && valueInput && params[keyInput.value] !== undefined) {
                        valueInput.value = params[keyInput.value];
                    }
                }

                const headerRowsContainer = card.querySelector('[data-param-type="headers"]');
                if (headerRowsContainer) {
                    const existingRows = headerRowsContainer.querySelectorAll('.param-row');
                    for (const key in headers) {
                        if (key === 'Content-Type') continue;
                        
                        let found = false;
                        for (const row of existingRows) {
                            const keyInput = row.querySelector('.param-key');
                            if (keyInput && keyInput.value === key) {
                                const valueInput = row.querySelector('.param-value');
                                if (valueInput) valueInput.value = headers[key];
                                found = true;
                                break;
                            }
                        }
                        if (!found && headerRowsContainer) {
                            const paramRows = headerRowsContainer.querySelector('.param-rows');
                            if (paramRows) {
                                const rowHtml = `
                                    <div class="param-row">
                                        <input type="text" class="param-key" placeholder="Header 名" value="${this.escapeHtml(key)}">
                                        <input type="text" class="param-value" placeholder="值" value="${this.escapeHtml(headers[key])}">
                                        <button class="btn btn-secondary btn-sm variable-delete-btn" onclick="apiDocRenderer.removeParamRow(this)">✕</button>
                                    </div>
                                `;
                                paramRows.insertAdjacentHTML('beforeend', rowHtml);
                            }
                        }
                    }
                }

                const contentTypeSelect = card.querySelector('.content-type-select');
                if (contentTypeSelect && item.request.headers && item.request.headers['Content-Type']) {
                    contentTypeSelect.value = item.request.headers['Content-Type'];
                }

                const bodyEditor = card.querySelector('.request-body-editor');
                if (bodyEditor && body) {
                    if (typeof body === 'object') {
                        bodyEditor.value = JSON.stringify(body, null, 2);
                    } else {
                        bodyEditor.value = body;
                    }
                }
            }

            alert('已恢复测试参数，点击"发送请求"即可重发');
        }, 300);
    }
}

const apiDocRenderer = new APIDocRenderer();