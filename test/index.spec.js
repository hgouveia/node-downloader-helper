const fs = require('fs');
const https = require('https');
const { join } = require('path');
const { homedir } = require('os');
const { expect } = require('chai');
const { DownloaderHelper } = require('../src');

jest.mock('fs');
jest.mock('http');
jest.mock('https');

// http/https request object
function getRequestFn(requestOptions) {
    return (opts, callback) => {
        callback({
            body: requestOptions.body || '',
            on: jest.fn(),
            pipe: jest.fn(),
            statusCode: requestOptions.statusCode || 200,
            // Node 27 gives headers without a prototype
            headers: Object.assign(Object.create(null), requestOptions.headers),
            unpipe: jest.fn(),
            destroy: jest.fn(),
        });
        return {
            on: jest.fn(),
            end: jest.fn(),
            abort: jest.fn(),
            write: jest.fn(),
            destroy: jest.fn(),
        };
    };
}

const downloadURL = 'https://proof.ovh.net/files/1Gb.dat'; // https://proof.ovh.net/files/
describe('DownloaderHelper', function () {

    describe('constructor', function () {
        afterEach(() => {
            jest.resetAllMocks();
        });

        it('should create a instance', function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });

            expect(function () {
                const dl = new DownloaderHelper(downloadURL, __dirname);
            }).to.not.throw();
        });

        it('should fail if url is not a string', function () {
            expect(function () {
                const dl = new DownloaderHelper(1234, __dirname);
            }).to.throw('URL should be a string');
        });

        it('should fail if url is empty', function () {
            expect(function () {
                const dl = new DownloaderHelper('', __dirname);
            }).to.throw("URL couldn't be empty");
        });

        it('should fail if destination folder is not a string', function () {
            expect(function () {
                const dl = new DownloaderHelper(downloadURL, {});
            }).to.throw('Destination Folder should be a string');
        });

        it('should fail if destination folder is empty', function () {
            expect(function () {
                const dl = new DownloaderHelper(downloadURL, '');
            }).to.throw("Destination Folder couldn't be empty");
        });

        it("should fail if destination folder doesn' exist", function () {
            expect(function () {
                const home = homedir();
                const nonExistingPath = home + '/dh_' + new Date().getTime();
                const dl = new DownloaderHelper(downloadURL, nonExistingPath);
            }).to.throw('Destination Folder must exist');
        });

        it("should fail if destination folder is not a directory", function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => false });

            expect(function () {
                const dl = new DownloaderHelper(downloadURL, __dirname);
            }).to.throw('Destination Folder must be a directory');
        });

        it("should fail if destination folder is not writable", function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });
            fs.accessSync.mockImplementation(() => {
                throw new Error();
            });

            expect(function () {
                const dl = new DownloaderHelper(downloadURL, __dirname);
            }).to.throw('Destination Folder must be writable');
        });

    });

    describe('__getFileNameFromOpts', function () {
        let fileName, fileNameExt;

        beforeEach(function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });
            fileName = 'myfilename.zip';
            fileNameExt = 'zip';
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it("should return the same file name when an empty string is passed in the 'fileName' opts", function () {
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: ''
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(fileName);
        });


        it("should rename the file name when string is passed in the 'fileName' opts", function () {
            const newFileName = 'mynewname.7z';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: newFileName
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName);
        });


        it("should rename the file name when callback is passed in the 'fileName' opts", function () {
            const PREFIX = 'MY_PREFIX_';
            const cb = function (_fileName, _filePath) {
                return PREFIX + _fileName;
            };
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: cb
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(PREFIX + fileName);
        });

        it("callback should return fileName and filePath", function (done) {
            const fullPath = join(__dirname, fileName);
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: function (_fileName, _filePath) {
                    expect(_fileName).to.be.equal(fileName);
                    expect(_filePath).to.be.equal(fullPath);
                    done();
                }
            });
            dl.__getFileNameFromOpts(fileName);
        });

        it("callback should return fileName, filePath and contentType if a response is provided", function (done) {
            const fileNameFromURL = downloadURL.split('/').pop();
            const fullPath = join(__dirname, fileNameFromURL);
            const contentType = 'application/zip';

            fs.createWriteStream.mockReturnValue({ on: jest.fn() });
            https.request.mockImplementation(getRequestFn({
                statusCode: 200,
                headers: {
                    'content-type': contentType,
                }
            }));

            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: function (_fileName, _filePath, _contentType) {
                    expect(_fileName).to.be.equal(fileNameFromURL);
                    expect(_filePath).to.be.equal(fullPath);
                    expect(_contentType).to.be.equal(contentType);
                    done();
                    return fileNameFromURL;
                }
            });
            dl.start();
        });

        it("should rename only the file name and not the extension when a object is passed in the 'fileName' opts with only 'name' attr", function () {
            const newFileName = 'mynewname';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: { name: newFileName }
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName + '.' + fileNameExt);
        });

        it("should rename only the file name and not the extension when a object is passed in the 'fileName' opts with 'name' and false 'ext' attr", function () {
            const newFileName = 'mynewname';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: { name: newFileName, ext: false }
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName + '.' + fileNameExt);
        });

        it("should rename the file name and custom extension when a object is passed in the 'fileName' opts with 'name' and string 'ext' attr", function () {
            const newFileName = 'mynewname';
            const newFilenameExt = '7z';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: { name: newFileName, ext: newFilenameExt }
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName + '.' + newFilenameExt);
        });

        it("should rename the file name and custom extension when a object is passed in the 'fileName' opts with 'name' and string 'ext' attr", function () {
            const newFileName = 'mynewname';
            const newFilenameExt = '7z';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: { name: newFileName, ext: newFilenameExt }
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName + '.' + newFilenameExt);
        });

        it("should rename the full file name when a object is passed in the 'fileName' opts with 'name' and true in 'ext' attr", function () {
            const newFileName = 'mynewname.7z';
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                fileName: { name: newFileName, ext: true }
            });
            const result = dl.__getFileNameFromOpts(fileName);
            expect(result).to.be.equal(newFileName);
        });

    });

    describe('__getFileNameFromHeaders', function () {
        beforeEach(function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it("should append '.html' to a file if there is no 'content-disposition' header and no 'path'", function () {
            const newFileName = 'google.html';
            const dl = new DownloaderHelper('https://google.com/', __dirname, {
                fileName: { name: newFileName, ext: true }
            });
            const result = dl.__getFileNameFromHeaders({});
            expect(result).to.be.equal(newFileName);
        });

        it("should *not* append '.html' to a file if there *is* 'content-disposition' header but no 'path'", function () {
            const newFileName = 'filename.jpg';
            const dl = new DownloaderHelper('https://google.com/', __dirname, {
                fileName: { name: newFileName, ext: true }
            });
            const result = dl.__getFileNameFromHeaders({
                'content-disposition': 'Content-Disposition: attachment; filename="' + newFileName + '"',
            });
            expect(result).to.be.equal(newFileName);
        });

        it("should keep leading dots but remove trailing dots for auto-generated file names", function () {
            const newFileName = '.gitignore.';
            const expectedFileName = '.gitignore';
            const dl = new DownloaderHelper('https://google.com/', __dirname, {
                // fileName: { name: newFileName, ext: true }
            });
            const result = dl.__getFileNameFromHeaders({
                'content-disposition': 'Content-Disposition: attachment; filename="' + newFileName + '"',
            });
            expect(result).to.be.equal(expectedFileName);
        });

        it("should not modify the filename when providing a callback", function () {
            const newFileName = '.gitignore.';
            const expectedFileName = newFileName
            const dl = new DownloaderHelper('https://google.com/', __dirname, {
                fileName: () => '.gitignore.'
            });
            const result = dl.__getFileNameFromHeaders({
                'content-disposition': 'Content-Disposition: attachment; filename="' + newFileName + '"',
            });
            expect(result).to.be.equal(expectedFileName);
        });

        it("should parse all 'content-disposition' headers", function () {
            const dl = new DownloaderHelper('https://google.com/', __dirname);

            const tests = [
                // eslint-disable-next-line quotes
                { header: `attachment; filename="Setup64.exe"; filename*=UTF-8''Setup64.exe`, fileName: 'Setup64.exe' },
                // eslint-disable-next-line quotes
                { header: `attachment; filename*=UTF-8''Setup64.exe`, fileName: 'Setup64.exe' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename="EURO rates";filename*=utf-8''%e2%82%ac%20rates`, fileName: '%e2%82%ac%20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename=EURO rates`, fileName: 'EURO rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename=EURO rates; filename*=utf-8''%e2%82%ac%20rates`, fileName: '%e2%82%ac%20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment; filename*= UTF-8''%e2%82%ac%20rates`, fileName: '%e2%82%ac%20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename*=utf-8''%e2%82%ac%20rates;filename="EURO rates"`, fileName: '%e2%82%ac%20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename*=utf-8''%e2%82%ac%20rates;filename=EURO rates`, fileName: '%e2%82%ac%20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;filename*=utf-8''%e2%82%ac% 20rates;filename=EURO rates   `, fileName: '%e2%82%ac% 20rates' },
                // eslint-disable-next-line quotes
                { header: `attachment;fIlEnAmE=EURO rates`, fileName: 'EURO rates' },
                // eslint-disable-next-line quotes
                { header: `attachment; filename*=UTF-8'en'Setup64.exe`, fileName: 'Setup64.exe' },
            ]

            tests.forEach(x => {
                expect(dl.__getFileNameFromHeaders({ 'content-disposition': x.header }, null)).to.be.equal(x.fileName)
            })

        });

        describe('__getReqOptions', () => {
            it("it should return the correct parsed options", function () {
                const dl = new DownloaderHelper('https://www.google.com/search?q=javascript', __dirname, {
                    headers: { 'user-agent': 'my-user-agent' }
                });
                const options = dl.__getReqOptions(dl.__opts.method, dl.url, dl.__opts.headers);
                expect(options.protocol).to.be.equal('https:');
                expect(options.host).to.be.equal('www.google.com');
                expect(options.port).to.be.equal('');
                expect(options.method).to.be.equal('GET');
                expect(options.path).to.be.equal('/search?q=javascript');
                expect(options.headers['user-agent']).to.be.equal('my-user-agent');
            });

        });
    });

    describe('__initProtocol', function () {
        beforeEach(function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it("protocol should be http", function () {
            const dl = new DownloaderHelper(downloadURL.replace('https:', 'http:'), __dirname);
            expect(dl.__protocol.STATUS_CODES).to.be.not.undefined;
        });

        it("protocol should be https", function () {
            // NOTE: STATUS_CODES property seems to be available only in http module
            const dl = new DownloaderHelper(downloadURL, __dirname);
            expect(dl.__protocol.STATUS_CODES).to.be.undefined;
        });

        it("protocol should has https Agent", function () {
            const dl = new DownloaderHelper(downloadURL, __dirname);
            expect(dl.__reqOptions.agent).to.be.not.undefined;
        });

        it("protocol should has http Agent", function () {
            const dl = new DownloaderHelper(downloadURL.replace('https:', 'http:'), __dirname);
            expect(dl.__reqOptions.agent).to.be.not.undefined;
        });

        it("protocol should has custom http Agent", function () {
            const dl = new DownloaderHelper(downloadURL, __dirname, {
                httpsRequestOptions: { agent: 'myCustomAgent' }
            });
            expect(dl.__reqOptions.agent).to.be.equal('myCustomAgent');
        });

        it("protocol should has custom https Agent", function () {
            const dl = new DownloaderHelper(downloadURL.replace('https:', 'http:'), __dirname, {
                httpRequestOptions: { agent: 'myCustomAgent' }
            });
            expect(dl.__reqOptions.agent).to.be.equal('myCustomAgent');
        });
    });

    describe('download', function () {
        beforeEach(function () {
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });
        });
        afterEach(() => {
            jest.resetAllMocks();
        });
        it("if the content-length is not present when the download starts, it should return null as totalSize", function (done) {
            fs.createWriteStream.mockReturnValue({ on: jest.fn() });
            https.request.mockImplementation(getRequestFn({
                statusCode: 200,
                headers: {
                    'content-type': 'application/zip',
                }
            }));
            const dl = new DownloaderHelper(downloadURL, __dirname);
            dl.on('download', downloadInfo => {
                expect(downloadInfo.totalSize).to.be.null;
                done();
            });
            dl.start();
        });

        it("if the content-length is not present when .getTotalSize() is triggered, should return null as total", function (done) {
            fs.createWriteStream.mockReturnValue({ on: jest.fn() });
            https.request.mockImplementation(getRequestFn({
                statusCode: 200,
                headers: {
                    'content-type': 'application/zip',
                }
            }));
            const dl = new DownloaderHelper(downloadURL, __dirname);
            dl.getTotalSize().then(info => {
                expect(info.total).to.be.null;
                done();
            });
        });

        it("follows a redirect", function (done) {
            const redirectURL = 'https://proof.ovh.net/files/other.dat';
            fs.createWriteStream.mockReturnValue({ on: jest.fn() });
            https.request.mockImplementationOnce(getRequestFn({
                statusCode: 302,
                headers: { 'location': redirectURL }
            }));
            https.request.mockImplementationOnce(getRequestFn({
                statusCode: 200,
                headers: { 'content-disposition': 'attachment; filename="name.dat"' }
            }));
            const onRedirected = jest.fn();
            const dl = new DownloaderHelper(downloadURL, __dirname, { override: true });
            dl.on('error', done);
            dl.on('redirected', onRedirected);
            dl.on('download', downloadInfo => {
                expect(onRedirected.mock.calls).to.deep.equal([[redirectURL, downloadURL]]);
                expect(downloadInfo.fileName).to.equal('name.dat');
                done();
            });
            dl.start().catch(done);
        });

        it("performs retry when the request fails", function (done) {
            fs.createWriteStream.mockReturnValue({ on: jest.fn() });
            https.request.mockImplementationOnce(getRequestFn({
                statusCode: 502,
                headers: {
                    'content-type': 'application/zip',
                }
            }));
            https.request.mockImplementationOnce(getRequestFn({
                statusCode: 200,
                headers: {
                    'content-type': 'application/zip',
                }
            }));
            const dl = new DownloaderHelper(downloadURL, __dirname, { retry: { maxRetries: 2, delay: 0 } });
            dl.on('download',
                () => {
                    done();
                });
            dl.start();
        })
    });

    describe('__uniqFileNameSync', function () {
        let dl;
        beforeEach(function () {
            fs.accessSync.mockClear();
            fs.existsSync.mockReturnValue(true);
            fs.statSync.mockReturnValue({ isDirectory: () => true });

            dl = new DownloaderHelper(downloadURL, __dirname);
        });
        afterEach(() => {
            jest.resetAllMocks();
        });

        it('should return unique filename with single extension when file exists', function () {
            fs.accessSync.mockImplementation((_path) => {
                if (_path.includes('(1)')) {
                    throw new Error('File does not exist');
                }
                return undefined;
            });

            const result = dl.__uniqFileNameSync('/path/myfile.txt');
            expect(result).to.equal('/path/myfile (1).txt');
        });

        it('should return unique filename with double extension (.tar.gz) when file exists', function () {
            fs.accessSync.mockImplementation((path) => {
                if (path.includes('(2)')) {
                    throw new Error('File does not exist');
                }
                return undefined;
            });

            const result = dl.__uniqFileNameSync('/path/myfile.tar.gz');
            expect(result).to.equal('/path/myfile (2).tar.gz');
        });

        it('should return unique filename with triple extension when file exists', function () {
            fs.accessSync.mockImplementation((path) => {
                if (path.includes('(3)')) {
                    throw new Error('File does not exist');
                }
                return undefined;
            });

            const result = dl.__uniqFileNameSync('/path/archive.tar.gz.bak');
            expect(result).to.equal('/path/archive (3).tar.gz.bak');
        });

        it('should return original path when file does not exist', function () {
            fs.accessSync.mockImplementation(() => {
                throw new Error('File does not exist');
            });

            const result = dl.__uniqFileNameSync('/path/newfile.txt');
            expect(result).to.equal('/path/newfile.txt');
        });

        it('should return original path when input is empty string', function () {
            const result = dl.__uniqFileNameSync('');
            expect(result).to.equal('');
        });

        it('should return original path when input is not a string', function () {
            const result = dl.__uniqFileNameSync(null);
            expect(result).to.be.null;
        });

        it('should handle file with no extension', function () {
            fs.accessSync.mockImplementation((path) => {
                if (path.includes('(1)')) {
                    throw new Error('File does not exist');
                }
                return undefined;
            });

            const result = dl.__uniqFileNameSync('/path/README');
            expect(result).to.equal('/path/README (1)');
        });

        it('should correctly parse and increment counter from existing filename', function () {
            fs.accessSync.mockImplementation((path) => {
                if (path.includes('(2)')) {
                    throw new Error('File does not exist');
                }
                return undefined;
            });

            const result = dl.__uniqFileNameSync('/path/myfile (1).tar.gz');
            expect(result).to.equal('/path/myfile (2).tar.gz');
        });
    });
});
